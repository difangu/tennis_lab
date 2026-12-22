import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CoachingReportPayload, CoachingReportRecord } from '../types';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const REPORTS_COLLECTION = 'coachingReports';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl(): string {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface SignInResult {
  user: User | null;
  errorCode?: string;
  errorMessage?: string;
  needsStandaloneTab?: boolean;
}

export async function signInWithGoogle(): Promise<SignInResult> {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { user: null };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    return { user: cred.user };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'auth/unknown';
    const message = err instanceof Error ? err.message : String(err);
    const popupFailureCodes = new Set([
      'auth/popup-blocked',
      'auth/popup-closed-by-user',
      'auth/cancelled-popup-request',
      'auth/unauthorized-domain',
    ]);
    return {
      user: null,
      errorCode: code,
      errorMessage: message,
      needsStandaloneTab: isEmbeddedPreview() || popupFailureCodes.has(code),
    };
  }
}

export async function signOutCoach(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuthState(cb: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function sanitizeString(input: string, maxLength: number, fallback = ''): string {
  const trimmed = input.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

function sanitizeReportPayload(uid: string, payload: CoachingReportPayload) {
  return {
    ownerId: uid,
    playerName: sanitizeString(payload.playerName, 80, 'Unassigned Player'),
    clipName: sanitizeString(payload.clipName, 140, 'Tennis Video Clip'),
    strokeType: payload.strokeType,
    handedness: payload.handedness,
    overallRating: Math.max(0, Math.min(10, Number(payload.overallRating.toFixed(1)))),
    ratingTier: sanitizeString(payload.ratingTier, 80, 'Evaluated'),
    pillarScores: payload.pillarScores.slice(0, 6).map((p) => ({
      key: sanitizeString(p.key, 40, 'metric'),
      label: sanitizeString(p.label, 80, 'Metric'),
      score: Math.max(0, Math.min(10, Number(p.score.toFixed(1)))),
      measured: sanitizeString(p.measured, 60, '—'),
      benchmark: sanitizeString(p.benchmark, 60, '—'),
      status: p.status,
      detail: sanitizeString(p.detail, 240, ''),
    })),
    keyMetrics: {
      minKneeAngle: Number(payload.keyMetrics.minKneeAngle.toFixed(1)),
      contactElbowAngle: Number(payload.keyMetrics.contactElbowAngle.toFixed(1)),
      maxShoulderTilt: Number(payload.keyMetrics.maxShoulderTilt.toFixed(1)),
      hipShoulderSep: Number(payload.keyMetrics.hipShoulderSep.toFixed(1)),
      peakWristSpeed: Number(payload.keyMetrics.peakWristSpeed.toFixed(2)),
      headStability: Number(payload.keyMetrics.headStability.toFixed(1)),
      stanceRatio: Number(payload.keyMetrics.stanceRatio.toFixed(2)),
      framesAnalyzed: Math.max(0, Math.round(payload.keyMetrics.framesAnalyzed)),
    },
    strengths: payload.strengths.slice(0, 6).map((s) => sanitizeString(s, 260)),
    corrections: payload.corrections.slice(0, 6).map((s) => sanitizeString(s, 260)),
    drills: payload.drills.slice(0, 6).map((s) => sanitizeString(s, 260)),
    coachNotes: sanitizeString(payload.coachNotes, 2000, ''),
    customAnnotationsCount: Math.max(0, Math.round(payload.customAnnotationsCount)),
    durationSec: Math.max(0, Number(payload.durationSec.toFixed(2))),
    orchestratorSummary: sanitizeString(payload.orchestratorSummary, 600, ''),
    councilRatings: {
      alcaraz: Math.max(0, Math.min(10, Number(payload.councilRatings.alcaraz.toFixed(1)))),
      federer: Math.max(0, Math.min(10, Number(payload.councilRatings.federer.toFixed(1)))),
      nadal: Math.max(0, Math.min(10, Number(payload.councilRatings.nadal.toFixed(1)))),
      ferrero: Math.max(0, Math.min(10, Number(payload.councilRatings.ferrero.toFixed(1)))),
      mouratoglou: Math.max(0, Math.min(10, Number(payload.councilRatings.mouratoglou.toFixed(1)))),
    },
  };
}

export function subscribeCoachingReports(
  uid: string,
  onReports: (reports: CoachingReportRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, REPORTS_COLLECTION), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items: CoachingReportRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          const fallbackRating = Number(data.overallRating ?? 0);
          return {
            id: d.id,
            ownerId: String(data.ownerId ?? uid),
            playerName: String(data.playerName ?? 'Unassigned Player'),
            clipName: String(data.clipName ?? 'Tennis Clip'),
            strokeType: data.strokeType ?? 'forehand',
            handedness: data.handedness ?? 'right',
            overallRating: fallbackRating,
            ratingTier: String(data.ratingTier ?? ''),
            pillarScores: Array.isArray(data.pillarScores) ? data.pillarScores : [],
            keyMetrics: data.keyMetrics ?? {
              minKneeAngle: 0,
              contactElbowAngle: 0,
              maxShoulderTilt: 0,
              hipShoulderSep: 0,
              peakWristSpeed: 0,
              headStability: 0,
              stanceRatio: 0,
              framesAnalyzed: 0,
            },
            strengths: Array.isArray(data.strengths) ? data.strengths : [],
            corrections: Array.isArray(data.corrections) ? data.corrections : [],
            drills: Array.isArray(data.drills) ? data.drills : [],
            coachNotes: String(data.coachNotes ?? ''),
            customAnnotationsCount: Number(data.customAnnotationsCount ?? 0),
            durationSec: Number(data.durationSec ?? 0),
            orchestratorSummary: String(data.orchestratorSummary ?? ''),
            councilRatings: data.councilRatings ?? {
              alcaraz: fallbackRating,
              federer: fallbackRating,
              nadal: fallbackRating,
              ferrero: fallbackRating,
              mouratoglou: fallbackRating,
            },
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          } as CoachingReportRecord;
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onReports(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, REPORTS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveCoachingReport(
  uid: string,
  payload: CoachingReportPayload
): Promise<string> {
  const clean = sanitizeReportPayload(uid, payload);
  try {
    const ref = await addDoc(collection(db, REPORTS_COLLECTION), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, REPORTS_COLLECTION);
  }
}

export async function updateCoachingReportNotes(
  reportId: string,
  playerName: string,
  coachNotes: string
): Promise<void> {
  const docPath = `${REPORTS_COLLECTION}/${reportId}`;
  try {
    await updateDoc(doc(db, REPORTS_COLLECTION, reportId), {
      playerName: sanitizeString(playerName, 80, 'Unassigned Player'),
      coachNotes: sanitizeString(coachNotes, 2000, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function deleteCoachingReport(reportId: string): Promise<void> {
  const docPath = `${REPORTS_COLLECTION}/${reportId}`;
  try {
    await deleteDoc(doc(db, REPORTS_COLLECTION, reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}
