import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileCode2,
  FolderGit2,
  Image as ImageIcon,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { addDoc, collection, doc, limit, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase.ts';
import { optimizeImageFile } from '../utils/imageOptimizer.ts';
import { formatElapsedSec, useElapsedTimer } from '../hooks/useElapsedTimer.ts';

interface AdminAiEditorPanelProps {
  adminToken: string;
  language?: string;
  onRefreshStore?: () => Promise<void> | void;
  onSessionExpired?: () => void;
}

interface FirebaseLogEntry {
  id: string;
  kind: 'chat' | 'diagnose' | 'push';
  prompt: string;
  result: string;
  createdAtMs: number;
}

interface StatusInfo {
  geminiConfigured: boolean;
  groqConfigured?: boolean;
  openRouterConfigured?: boolean;
  githubConfigured: boolean;
  databaseConfigured: boolean;
  firebaseConfigured?: boolean;
  defaultRepo: string;
  defaultBranch: string;
  maxVisionImages?: number;
}

interface RepoFile {
  path: string;
  size: number;
}

interface ProposedChange {
  path: string;
  action: 'update' | 'create';
  reason: string;
  content: string;
  warnings?: string[];
  added?: number;
  removed?: number;
  diffPreview?: string;
  astChecked?: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUrl?: string;
  imageUrls?: string[];
  inspectedFiles?: string[];
  commitMessage?: string;
  changes?: ProposedChange[];
  pushedUrl?: string;
  parentCommitSha?: string;
  revertedUrl?: string;
  durationSec?: number;
  pushDurationSec?: number;
  githubIssue?: string;
  aiProvider?: string;
}

const CHAT_STORAGE_KEY = 'shopnexa_admin_ai_chat_v1';
const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /sites/{siteId} {
      allow read: if request.auth != null && resource.data.ownerId == request.auth.uid;
      allow create, update: if request.auth != null
        && request.resource.data.ownerId == request.auth.uid
        && (!exists(/databases/$(database)/documents/sites/$(siteId)) || resource.data.ownerId == request.auth.uid);
      allow delete: if false;

      match /aiLogs/{logId} {
        allow read: if request.auth != null && resource.data.ownerId == request.auth.uid;
        allow create: if request.auth != null
          && request.resource.data.ownerId == request.auth.uid
          && request.resource.data.siteId == siteId;
        allow update, delete: if false;
      }
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;
const QUICK_PROMPTS = [
  'আমার ওয়েবসাইটে কোনো সমস্যা বা এরর আছে কিনা চেক করো',
  'হোমপেজের ডিজাইন আরও সুন্দর ও মোবাইল-ফ্রেন্ডলি করো',
  'GitHub রিপো ও build সেটিং চেক করো',
  'নতুন একটি পরিচিতি সেকশন বা ব্যানার যোগ করে দাও',
];

function DiffPreviewBlock({ diffText }: { diffText: string }) {
  const lines = diffText.split('\n');
  return (
    <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-zinc-950 p-2.5 text-[11px] leading-relaxed font-mono">
      {lines.map((line, i) => {
        const cls = line.startsWith('+')
          ? 'text-emerald-300 bg-emerald-950/50'
          : line.startsWith('-')
          ? 'text-rose-300 bg-rose-950/50'
          : line.startsWith('@@')
          ? 'text-sky-300'
          : 'text-zinc-300';
        return (
          <div key={i} className={`whitespace-pre px-1 rounded-sm ${cls}`}>
            {line || ' '}
          </div>
        );
      })}
    </pre>
  );
}

export function AdminAiEditorPanel({ adminToken, onRefreshStore, onSessionExpired }: AdminAiEditorPanelProps) {
  const [mode, setMode] = useState<'chat' | 'editor'>('chat');
  const [status, setStatus] = useState<StatusInfo | null>(null);
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('main');

  // Firebase state
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [fbSiteId, setFbSiteId] = useState<string>('');
  const [fbSavedCount, setFbSavedCount] = useState<number>(0);
  const [fbLogs, setFbLogs] = useState<FirebaseLogEntry[]>([]);
  const [fbRuleBlocked, setFbRuleBlocked] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const restoredFromFbRef = useRef(false);

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const raw = localStorage.getItem(CHAT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [
      {
        id: 'welcome',
        role: 'assistant',
        text: 'আসসালামু আলাইকুম! আমি আপনার Gemini AI ডেভেলপার। ওয়েবসাইটের যেকোনো সমস্যা, স্ক্রিনশট, ডিজাইন পরিবর্তন বা নতুন ফিচারের ছবি এখানে দিন (আপলোড, কপি-পেস্ট Ctrl+V অথবা ড্র্যাগ-অ্যান্ড-ড্রপ)—আমি নিজেই GitHub রিপোর আসল ফাইল পড়ে নিরাপদভাবে এডিট ও সিনট্যাক্স চেক করে দেব।',
      },
    ];
  });
  const [chatInput, setChatInput] = useState('');
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [preparingImages, setPreparingImages] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);
  const [pushingMsgId, setPushingMsgId] = useState('');
  const [revertingMsgId, setRevertingMsgId] = useState('');
  const [expandedDiffs, setExpandedDiffs] = useState<Record<string, boolean>>({});
  const [excludedPaths, setExcludedPaths] = useState<Record<string, Record<string, boolean>>>({});
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Manual file editor state
  const [files, setFiles] = useState<RepoFile[]>([]);
  const [search, setSearch] = useState('');
  const [loadingTree, setLoadingTree] = useState(false);
  const [selectedPath, setSelectedPath] = useState('');
  const [newFilePath, setNewFilePath] = useState('');
  const [fileSha, setFileSha] = useState('');
  const [content, setContent] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [editorImages, setEditorImages] = useState<string[]>([]);
  const [editorDiffPreview, setEditorDiffPreview] = useState<string>('');
  const [editorStats, setEditorStats] = useState<{ added: number; removed: number } | null>(null);
  const [aiEditing, setAiEditing] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [pushing, setPushing] = useState(false);
  const [commitUrl, setCommitUrl] = useState('');
  const editorFileInputRef = useRef<HTMLInputElement | null>(null);

  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Live elapsed timers for every AI & GitHub action
  const chatTimer = useElapsedTimer(chatSending);
  const batchPushTimer = useElapsedTimer(Boolean(pushingMsgId));
  const editorAiTimer = useElapsedTimer(aiEditing);
  const editorPushTimer = useElapsedTimer(pushing);
  const repoLoadTimer = useElapsedTimer(loadingTree);

  const authHeaders = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
  };

  useEffect(() => {
    const recent = messages.slice(-20);
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(recent));
    } catch {
      try {
        const compact = recent.map(({ imageUrl: _img, imageUrls: _imgs, ...rest }) => rest);
        localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(compact));
      } catch {
        // ignore storage errors
      }
    }
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!fbUser) {
      setFbSiteId('');
      setFbSavedCount(0);
      setFbLogs([]);
      setFbRuleBlocked(false);
      restoredFromFbRef.current = false;
      return;
    }
    let createdOnce = false;
    const q = query(collection(db, 'sites'), where('ownerId', '==', fbUser.uid), limit(1));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setFbRuleBlocked(false);
        if (!snap.empty) {
          setFbSiteId(snap.docs[0].id);
        } else if (!createdOnce) {
          createdOnce = true;
          const siteRef = doc(db, 'sites', fbUser.uid);
          setDoc(
            siteRef,
            {
              ownerId: fbUser.uid,
              name: 'SHOPNEXA MERIDIAN STORE',
              repo: repo || 'ronivv290-glitch/SHOPNEXA-MERIDIAN-STORE-',
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          )
            .then(() => {
              setFbRuleBlocked(false);
              setFbSiteId(fbUser.uid);
            })
            .catch(() => {
              setFbRuleBlocked(true);
              setErrorMsg('Firestore Rules অনুমতি দিচ্ছে না। নিচের "Rules কপি করুন" বাটনে চেপে Firebase Console-এ Publish করুন।');
            });
        }
      },
      () => {
        setFbRuleBlocked(true);
        setErrorMsg('Firestore সংযোগে অনুমতি পাওয়া যায়নি। Rules পাবলিশ করা আছে কিনা দেখুন।');
      }
    );
    return unsub;
  }, [fbUser]);

  const restoreLogsToChat = (logs: FirebaseLogEntry[], onlyIfEmpty = false) => {
    if (logs.length === 0) return;
    setMessages((prev) => {
      const isInitialOnly =
        prev.length === 1 && (prev[0].id === 'welcome' || prev[0].id === 'welcome-reset');
      if (onlyIfEmpty && !isInitialOnly) return prev;
      const converted: ChatMessage[] = [];
      for (const entry of logs.slice(-10)) {
        if (entry.kind === 'push') {
          converted.push({
            id: `fb-p-${entry.id}`,
            role: 'assistant',
            text: `GitHub পুশ লগ: ${entry.prompt}\n${entry.result}`,
          });
        } else {
          if (entry.prompt) {
            converted.push({
              id: `fb-u-${entry.id}`,
              role: 'user',
              text: entry.prompt,
            });
          }
          if (entry.result) {
            converted.push({
              id: `fb-a-${entry.id}`,
              role: 'assistant',
              text: entry.result,
            });
          }
        }
      }
      if (converted.length === 0) return prev;
      return [
        {
          id: 'welcome-fb',
          role: 'assistant',
          text: `Firebase থেকে আপনার সর্বশেষ ${Math.min(logs.length, 10)}টি চ্যাট/পুশ রেকর্ড লোড হয়েছে। এখন Gemini আগের কাজের সাথে মিলিয়ে নিরাপদভাবে এগোবে।`,
        },
        ...converted,
      ];
    });
  };

  useEffect(() => {
    if (!fbUser || !fbSiteId) {
      setFbSavedCount(0);
      setFbLogs([]);
      return;
    }
    const q = query(collection(db, 'sites', fbSiteId, 'aiLogs'), where('ownerId', '==', fbUser.uid), limit(25));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setFbRuleBlocked(false);
        setFbSavedCount(snap.size);
        const rows: FirebaseLogEntry[] = snap.docs
          .map((d) => {
            const raw = d.data() as Record<string, any>;
            const ts = raw.createdAt;
            const createdAtMs =
              ts && typeof ts.toMillis === 'function'
                ? ts.toMillis()
                : ts && typeof ts.seconds === 'number'
                ? ts.seconds * 1000
                : 0;
            return {
              id: d.id,
              kind: (raw.kind === 'push' ? 'push' : raw.kind === 'diagnose' ? 'diagnose' : 'chat') as FirebaseLogEntry['kind'],
              prompt: String(raw.prompt || ''),
              result: String(raw.result || ''),
              createdAtMs,
            };
          })
          .sort((a, b) => a.createdAtMs - b.createdAtMs);
        setFbLogs(rows);
        if (!restoredFromFbRef.current && rows.length > 0) {
          restoredFromFbRef.current = true;
          restoreLogsToChat(rows, true);
        }
      },
      () => {
        setFbSavedCount(0);
      }
    );
    return unsub;
  }, [fbUser, fbSiteId]);

  const readRawDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read file'));
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });

  const processImageFiles = async (filesList: File[], target: 'chat' | 'editor') => {
    if (filesList.length === 0) return;
    setPreparingImages(true);
    setErrorMsg('');
    try {
      const nextUrls: string[] = [];
      for (const file of filesList) {
        if (!file.type.startsWith('image/')) continue;
        try {
          if (file.type === 'image/gif' || file.size <= 300 * 1024) {
            nextUrls.push(await readRawDataUrl(file));
          } else {
            nextUrls.push(await optimizeImageFile(file, 1280, 1280, 0.8));
          }
        } catch {
          nextUrls.push(await readRawDataUrl(file));
        }
      }
      if (nextUrls.length > 0) {
        if (target === 'chat') {
          setSelectedImages((prev) => [...prev, ...nextUrls]);
        } else {
          setEditorImages((prev) => [...prev, ...nextUrls]);
        }
      } else {
        setErrorMsg('অনুগ্রহ করে শুধু ছবির ফাইল (JPG, PNG, WEBP, GIF) নির্বাচন করুন।');
      }
    } catch {
      setErrorMsg('ছবি লোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setPreparingImages(false);
    }
  };

  const handleImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'chat' | 'editor'
  ) => {
    const filesList = Array.from(e.target.files || []);
    if (target === 'chat' && fileInputRef.current) fileInputRef.current.value = '';
    if (target === 'editor' && editorFileInputRef.current) editorFileInputRef.current.value = '';
    await processImageFiles(filesList, target);
  };

  const handlePasteImages = (e: React.ClipboardEvent, target: 'chat' | 'editor') => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void processImageFiles(imageFiles, target);
    }
  };

  const handleDropImages = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const dropped = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
    if (dropped.length > 0) {
      void processImageFiles(dropped, 'chat');
    }
  };

  const handleAdminAuthError = (statusCode: number, rawError?: string): string => {
    const lower = String(rawError || '').toLowerCase();
    const isAuthFailure =
      statusCode === 401 ||
      (statusCode === 403 &&
        (lower.includes('administrator privileges') ||
          lower.includes('authentication required') ||
          !lower));
    if (isAuthFailure) {
      setSessionExpired(true);
      return 'অ্যাডমিন সেশনের মেয়াদ শেষ হয়েছে (সার্ভার রিস্টার্ট হওয়ায়)। আপনার চ্যাট ও প্রস্তুত কোড নিরাপদ থাকবে—মুছবে না।';
    }
    return rawError || 'অনুরোধটি সম্পন্ন করা যায়নি।';
  };

  const saveLogToFirebase = async (kind: 'chat' | 'diagnose' | 'push', prompt: string, resultText: string) => {
    if (!fbUser || !fbSiteId) return;
    try {
      await addDoc(collection(db, 'sites', fbSiteId, 'aiLogs'), {
        ownerId: fbUser.uid,
        siteId: fbSiteId,
        kind,
        prompt: prompt.slice(0, 1200),
        result: resultText.slice(0, 6000),
        createdAt: serverTimestamp(),
      });
    } catch {
      setFbRuleBlocked(true);
    }
  };

  const checkGithubStatus = async (useCookieFallback = false): Promise<boolean> => {
    try {
      const headers: Record<string, string> = {};
      if (!useCookieFallback && adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }
      const r = await fetch('/api/admin/github/status', {
        credentials: 'include',
        headers,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (!useCookieFallback && (r.status === 401 || r.status === 403)) {
          const sessRes = await fetch('/api/admin/auth/session', { credentials: 'include' }).catch(() => null);
          const sessData = sessRes && sessRes.ok ? await sessRes.json().catch(() => ({})) : {};
          if (sessData?.authenticated) {
            return checkGithubStatus(true);
          }
        }
        setErrorMsg(handleAdminAuthError(r.status, d.error));
        return false;
      }
      setSessionExpired(false);
      setErrorMsg('');
      setStatus(d as StatusInfo);
      const resolvedRepo = d.defaultRepo || 'ronivv290-glitch/SHOPNEXA-MERIDIAN-STORE-';
      setRepo(resolvedRepo);
      setBranch(d.defaultBranch || 'main');
      if (resolvedRepo && d.githubConfigured) {
        void loadRepo(resolvedRepo, d.defaultBranch || 'main');
      }
      return true;
    } catch {
      setErrorMsg('AI ও GitHub স্ট্যাটাস যাচাই করা যায়নি।');
      return false;
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const headers: Record<string, string> = {};
        if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
        const r = await fetch('/api/admin/github/status', {
          credentials: 'include',
          headers,
        });
        const d = await r.json().catch(() => ({}));
        if (!active) return;
        if (!r.ok) {
          if (r.status === 401 || r.status === 403) {
            const sessRes = await fetch('/api/admin/auth/session', { credentials: 'include' }).catch(() => null);
            const sessData = sessRes && sessRes.ok ? await sessRes.json().catch(() => ({})) : {};
            if (!active) return;
            if (sessData?.authenticated) {
              await checkGithubStatus(true);
              return;
            }
          }
          setErrorMsg(handleAdminAuthError(r.status, d.error));
          return;
        }
        setSessionExpired(false);
        setStatus(d as StatusInfo);
        const resolvedRepo = d.defaultRepo || 'ronivv290-glitch/SHOPNEXA-MERIDIAN-STORE-';
        setRepo(resolvedRepo);
        setBranch(d.defaultBranch || 'main');
        if (resolvedRepo && d.githubConfigured) {
          void loadRepo(resolvedRepo, d.defaultBranch || 'main');
        }
      } catch {
        if (active) setErrorMsg('AI ও GitHub স্ট্যাটাস যাচাই করা যায়নি।');
      }
    })();
    return () => {
      active = false;
    };
  }, [adminToken]);

  const loadRepo = async (repoOverride?: string, branchOverride?: string) => {
    const targetRepo = (repoOverride ?? repo).trim();
    const targetBranch = (branchOverride ?? branch).trim() || 'main';
    setLoadingTree(true);
    try {
      const res = await fetch(
        `/api/admin/github/files?repo=${encodeURIComponent(targetRepo)}&branch=${encodeURIComponent(targetBranch)}`,
        {
          credentials: 'include',
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSessionExpired(false);
        setFiles(Array.isArray(data.files) ? data.files : []);
      } else if (res.status === 401 || res.status === 403) {
        setErrorMsg(handleAdminAuthError(res.status, data.error));
      }
    } finally {
      setLoadingTree(false);
    }
  };

  const handleSendChat = async (presetText?: string) => {
    const text = (presetText ?? chatInput).trim();
    if ((!text && selectedImages.length === 0) || chatSending || preparingImages) return;
    setErrorMsg('');
    setFeedback('');

    const currentImages = [...selectedImages];
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: text || `(${currentImages.length}টি স্ক্রিনশট/ছবি পাঠানো হয়েছে)`,
      imageUrl: currentImages[0] || undefined,
      imageUrls: currentImages.length > 0 ? currentImages : undefined,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput('');
    setSelectedImages([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setChatSending(true);

    const startedAt = Date.now();
    try {
      const res = await fetch('/api/admin/ai/chat', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          message:
            text ||
            `এই ${currentImages.length}টি স্ক্রিনশট/ছবি ভালোভাবে দেখে যেকোনো সমস্যা বা পরিবর্তনের নিরাপদ কোড তৈরি করে দিন।`,
          image: currentImages[0] || null,
          images: currentImages,
          repo: repo.trim(),
          branch: branch.trim() || 'main',
          history: nextHistory.slice(-8).map((m) => ({
            role: m.role,
            text: m.text,
          })),
          firebaseState: {
            connected: Boolean(fbUser && fbSiteId && !fbRuleBlocked),
            savedCount: fbSavedCount,
          },
          firebaseLogs: fbLogs.slice(-8).map((l) => ({
            kind: l.kind,
            prompt: l.prompt,
            result: l.result,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      const elapsedSec = (Date.now() - startedAt) / 1000;
      if (!res.ok) {
        const friendlyError = handleAdminAuthError(res.status, data.error || 'উত্তর পাওয়া যায়নি।');
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: `সমস্যা হয়েছে: ${friendlyError}`,
            durationSec: elapsedSec,
          },
        ]);
        return;
      }

      setSessionExpired(false);
      const proposedChanges: ProposedChange[] = Array.isArray(data.changes) ? data.changes : [];
      const ghStatus = data.githubStatus as
        | { tokenConfigured?: boolean; repo?: string; repoError?: string; blockedCount?: number }
        | undefined;
      let githubIssue = '';
      if (proposedChanges.length === 0) {
        if (ghStatus && !ghStatus.tokenConfigured) {
          githubIssue =
            'GitHub Push বাটন চালু করতে Render Environment-এ GITHUB_TOKEN যোগ করুন (repo: ronivv290-glitch/SHOPNEXA-MERIDIAN-STORE-)।';
        } else if (ghStatus?.repoError) {
          githubIssue = `GitHub ফাইল পড়া যায়নি: ${ghStatus.repoError}`;
        } else if (ghStatus && Number(ghStatus.blockedCount || 0) > 0) {
          githubIssue =
            'কোড প্যাচটি সেফটি/সিনট্যাক্স চেকে আটকে গেছে—দয়া করে নির্দিষ্ট ফাইলের নাম লিখে আবার চেষ্টা করুন বা ফাইল এডিটর ব্যবহার করুন।';
        }
      }
      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.reply || 'সম্পন্ন হয়েছে।',
        inspectedFiles: Array.isArray(data.inspectedFiles) ? data.inspectedFiles : [],
        commitMessage: data.commitMessage || 'Apply safe Gemini AI fix',
        changes: proposedChanges,
        durationSec: elapsedSec,
        githubIssue: githubIssue || undefined,
        aiProvider: typeof data.aiProvider === 'string' ? data.aiProvider : undefined,
      };
      setMessages((prev) => [...prev, aiMsg]);
      void saveLogToFirebase(
        'chat',
        text || `(${currentImages.length}টি স্ক্রিনশট পাঠানো হয়েছে)`,
        `${aiMsg.text}${aiMsg.changes && aiMsg.changes.length ? `\n\nFiles: ${aiMsg.changes.map((c) => c.path).join(', ')}` : ''}`
      );
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: 'সার্ভারের সাথে সংযোগ করা যায়নি। একটু পরে আবার চেষ্টা করুন।',
        },
      ]);
    } finally {
      setChatSending(false);
    }
  };

  const toggleFileSelection = (msgId: string, path: string) => {
    setExcludedPaths((prev) => {
      const current = prev[msgId] || {};
      return {
        ...prev,
        [msgId]: {
          ...current,
          [path]: !current[path],
        },
      };
    });
  };

  const toggleDiff = (key: string) => {
    setExpandedDiffs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleApplyAndPushFromChat = async (msg: ChatMessage) => {
    if (!msg.changes || msg.changes.length === 0) return;
    const msgExclusions = excludedPaths[msg.id] || {};
    const selectedChanges = msg.changes.filter((c) => !msgExclusions[c.path]);
    if (selectedChanges.length === 0) {
      setErrorMsg('অন্তত একটি ফাইল নির্বাচন করুন।');
      return;
    }
    if (status && !status.githubConfigured) {
      setErrorMsg('GitHub Push চালু করতে Render বা Settings-এ GITHUB_TOKEN ও GITHUB_REPO সেট করুন।');
      return;
    }

    setErrorMsg('');
    setFeedback('');
    setPushingMsgId(msg.id);
    const pushStartedAt = Date.now();
    try {
      const res = await fetch('/api/admin/github/push-batch', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          repo: repo.trim(),
          branch: branch.trim() || 'main',
          message: msg.commitMessage || 'Apply safe Gemini AI fix',
          autoDeploy: false,
          changes: selectedChanges.map((c) => ({
            path: c.path,
            action: c.action,
            content: c.content,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      const pushElapsedSec = (Date.now() - pushStartedAt) / 1000;
      if (!res.ok) {
        setErrorMsg(handleAdminAuthError(res.status, data.error || 'GitHub পুশ ব্যর্থ হয়েছে।'));
        return;
      }
      setSessionExpired(false);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                pushedUrl: data.commitUrl || '',
                parentCommitSha: data.parentCommitSha || '',
                pushDurationSec: pushElapsedSec,
              }
            : m
        )
      );
      const pushedList = selectedChanges.map((c) => c.path).join(', ');
      setFeedback(
        `${data.pushedCount || selectedChanges.length}টি ফাইল নিরাপদে একসাথে GitHub-এ পুশ হয়েছে (${formatElapsedSec(pushElapsedSec)}) — Render Auto-Deploy চালু থাকলে নিজেই একবারে লাইভ হবে।`
      );
      void saveLogToFirebase(
        'push',
        msg.commitMessage || 'GitHub Batch Push',
        `Pushed files: ${pushedList}${data.commitUrl ? ` (${data.commitUrl})` : ''}`
      );
      void loadRepo();
      void onRefreshStore?.();
    } catch {
      setErrorMsg('পুশ করার সময় সংযোগ বিচ্ছিন্ন হয়েছে।');
    } finally {
      setPushingMsgId('');
    }
  };

  const handleRevertPushFromChat = async (msg: ChatMessage) => {
    if (!msg.parentCommitSha || revertingMsgId) return;
    setErrorMsg('');
    setFeedback('');
    setRevertingMsgId(msg.id);
    try {
      const res = await fetch('/api/admin/github/revert', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          repo: repo.trim(),
          branch: branch.trim() || 'main',
          targetCommitSha: msg.parentCommitSha,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(handleAdminAuthError(res.status, data.error || 'আগের অবস্থায় ফেরত যাওয়া যায়নি।'));
        return;
      }
      setSessionExpired(false);
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, revertedUrl: data.commitUrl || 'reverted' } : m))
      );
      setFeedback('সফলভাবে আগের ঠিকঠাক ভার্সনে ফেরত যাওয়া হয়েছে! Render নিজেই আবার সেটি লাইভ করবে।');
      void saveLogToFirebase(
        'push',
        `Revert to ${msg.parentCommitSha.slice(0, 7)}`,
        `Reverted safely${data.commitUrl ? ` (${data.commitUrl})` : ''}`
      );
      void loadRepo();
      void onRefreshStore?.();
    } catch {
      setErrorMsg('ফেরত যাওয়ার সময় সংযোগ বিচ্ছিন্ন হয়েছে।');
    } finally {
      setRevertingMsgId('');
    }
  };

  const openProposedInEditor = (ch: ProposedChange, commitMsg?: string) => {
    setMode('editor');
    setSelectedPath(ch.path);
    setContent(ch.content);
    setFileSha('');
    setEditorDiffPreview(ch.diffPreview || '');
    setEditorStats(
      typeof ch.added === 'number' && typeof ch.removed === 'number'
        ? { added: ch.added, removed: ch.removed }
        : null
    );
    setCommitMessage(commitMsg || `Update ${ch.path}`);
    setFeedback(`${ch.path} ফাইলটি এডিটরে খোলা হয়েছে। চাইলে পরিবর্তন করে পুশ করতে পারেন।`);
  };

  const openFile = async (path: string) => {
    setErrorMsg('');
    setFeedback('');
    setCommitUrl('');
    setEditorDiffPreview('');
    setEditorStats(null);
    setLoadingFile(true);
    try {
      const res = await fetch(
        `/api/admin/github/file?repo=${encodeURIComponent(repo)}&branch=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}`,
        {
          credentials: 'include',
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(handleAdminAuthError(res.status, data.error || 'ফাইল খোলা যায়নি।'));
        return;
      }
      setSelectedPath(data.path || path);
      setFileSha(data.sha || '');
      setContent(data.content || '');
      setCommitMessage(`Update ${data.path || path}`);
    } finally {
      setLoadingFile(false);
    }
  };

  const handleManualAiEdit = async () => {
    if (!selectedPath || (!aiPrompt.trim() && editorImages.length === 0)) return;
    setErrorMsg('');
    setFeedback('');
    setAiEditing(true);
    const editStartedAt = Date.now();
    try {
      const res = await fetch('/api/admin/ai/edit-file', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          filePath: selectedPath,
          content,
          instruction: aiPrompt.trim(),
          images: editorImages,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const editElapsedSec = (Date.now() - editStartedAt) / 1000;
      if (!res.ok) {
        setErrorMsg(handleAdminAuthError(res.status, data.error || 'Gemini এডিট ব্যর্থ হয়েছে।'));
        return;
      }
      setSessionExpired(false);
      if (typeof data.updatedContent === 'string') setContent(data.updatedContent);
      setEditorDiffPreview(String(data.diffPreview || ''));
      setEditorStats(data.stats || null);
      setFeedback(
        `${data.summary || 'ফাইল নিরাপদে আপডেট প্রস্তুত (সেফটি ও সিনট্যাক্স চেক পাস)।'} (${formatElapsedSec(editElapsedSec)})`
      );
      setAiPrompt('');
      setEditorImages([]);
    } finally {
      setAiEditing(false);
    }
  };

  const handleManualPush = async () => {
    if (!selectedPath) return;
    setErrorMsg('');
    setPushing(true);
    const pushStartedAt = Date.now();
    try {
      const res = await fetch('/api/admin/github/push', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          repo: repo.trim(),
          branch: branch.trim() || 'main',
          path: selectedPath,
          content,
          sha: fileSha,
          message: commitMessage.trim() || `Update ${selectedPath}`,
          autoDeploy: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const pushElapsedSec = (Date.now() - pushStartedAt) / 1000;
      if (!res.ok) {
        setErrorMsg(handleAdminAuthError(res.status, data.error || 'GitHub পুশ ব্যর্থ হয়েছে।'));
        return;
      }
      setSessionExpired(false);
      if (data.newSha) setFileSha(data.newSha);
      setCommitUrl(data.commitUrl || '');
      setFeedback(
        `GitHub-এ নিরাপদে পুশ সম্পন্ন হয়েছে (${formatElapsedSec(pushElapsedSec)}) — Render Auto-Deploy চালু থাকলে নিজেই লাইভ হবে।`
      );
      void saveLogToFirebase(
        'push',
        commitMessage.trim() || `Update ${selectedPath}`,
        `Pushed file: ${selectedPath}${data.commitUrl ? ` (${data.commitUrl})` : ''}`
      );
    } finally {
      setPushing(false);
    }
  };

  const handleFirebaseLogin = async () => {
    setErrorMsg('');
    try {
      await signInWithPopup(auth, googleProvider);
      setFeedback('Firebase Google সিঙ্ক চালু হয়েছে!');
    } catch {
      setErrorMsg('Firebase লগইন হয়নি। Firebase Console > Authentication > Authorized domains-এ এই ডোমেইনটি যোগ আছে কিনা দেখুন।');
    }
  };

  const filtered = files.filter((f) => f.path.toLowerCase().includes(search.trim().toLowerCase()));

  let latestUnpushedMsg: ChatMessage | null = null;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const candidate = messages[i];
    if (candidate.role === 'assistant' && candidate.changes && candidate.changes.length > 0 && !candidate.pushedUrl) {
      latestUnpushedMsg = candidate;
      break;
    }
  }
  const latestUnpushedExclusions = latestUnpushedMsg ? excludedPaths[latestUnpushedMsg.id] || {} : {};
  const latestUnpushedSelectedCount = latestUnpushedMsg
    ? (latestUnpushedMsg.changes || []).filter((c) => !latestUnpushedExclusions[c.path]).length
    : 0;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">Gemini AI চ্যাট, স্ক্রিনশট ও GitHub পুশ</h2>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-600">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.geminiConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                Gemini AI
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.groqConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                Groq Free
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.openRouterConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                OpenRouter Free
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.githubConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                GitHub Push
              </span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                কোড সেফটি গার্ড চালু
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${fbUser ? 'text-emerald-600' : 'text-amber-500'}`} />
                Firebase {fbUser ? `(সিঙ্কড: ${fbSavedCount})` : '(প্রস্তুত)'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fbUser ? (
              <>
                {fbLogs.length > 0 && mode === 'chat' && (
                  <button
                    type="button"
                    onClick={() => restoreLogsToChat(fbLogs, false)}
                    className="px-3 py-1.5 text-xs font-medium border border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                  >
                    Firebase থেকে লোড ({fbLogs.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  className="px-3 py-1.5 text-xs border border-zinc-300 rounded-lg hover:bg-zinc-50"
                >
                  Firebase লগআউট
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleFirebaseLogin()}
                className="px-3 py-1.5 text-xs font-medium border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
              >
                Firebase সিঙ্ক করুন
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100">
          <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('chat')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 ${
                mode === 'chat' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              AI চ্যাট সহকারী
            </button>
            <button
              type="button"
              onClick={() => setMode('editor')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 ${
                mode === 'editor' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              ফাইল এডিটর
            </button>
          </div>

          {mode === 'chat' && (
            <button
              type="button"
              onClick={() => {
                setMessages([
                  {
                    id: 'welcome-reset',
                    role: 'assistant',
                    text: 'নতুন চ্যাট শুরু হয়েছে। আপনার ওয়েবসাইটের যেকোনো সমস্যা বা পরিবর্তনের কথা লিখুন, অথবা যত খুশি স্ক্রিনশট/ছবি আপলোড বা Ctrl+V করে পেস্ট করুন।',
                  },
                ]);
                localStorage.removeItem(CHAT_STORAGE_KEY);
              }}
              className="text-xs text-zinc-500 hover:text-red-700 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              চ্যাট মুছুন
            </button>
          )}
        </div>

        {sessionExpired && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
            <span>
              সার্ভার রিস্টার্ট হওয়ায় অ্যাডমিন সেশন যাচাই করতে পারেনি। <strong>চিন্তা করবেন না—আপনার চ্যাট ও প্রস্তুত কোড মুছবে না।</strong>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void checkGithubStatus(true)}
                className="px-3 py-1 border border-amber-400 bg-white hover:bg-amber-100 text-amber-900 font-semibold rounded-md"
              >
                পুনরায় চেক করুন
              </button>
              {onSessionExpired && (
                <button
                  type="button"
                  onClick={onSessionExpired}
                  className="px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white font-semibold rounded-md"
                >
                  আবার লগইন করুন
                </button>
              )}
            </div>
          </div>
        )}

        {fbRuleBlocked && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
            <span>Firebase Rules এখনো পাবলিশ করা হয়নি (Ronju প্রোজেক্টে)।</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(FIRESTORE_RULES_SNIPPET);
                  setFeedback('Firestore Rules কপি হয়েছে! এখন Firebase Console-এ পেস্ট করে Publish দিন।');
                }}
                className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white font-medium rounded-md"
              >
                Rules কপি করুন
              </button>
              <a
                href="https://console.firebase.google.com/project/ronju-b33f3/firestore/rules"
                target="_blank"
                rel="noreferrer"
                className="underline font-medium inline-flex items-center gap-1"
              >
                Rules পেজ খুলুন <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}

        {feedback && <p className="text-xs text-emerald-700 font-medium">{feedback}</p>}
        {errorMsg && <p className="text-xs text-red-700 font-medium">{errorMsg}</p>}
      </div>

      {mode === 'chat' ? (
        <div
          className={`relative bg-white border rounded-xl flex flex-col overflow-hidden transition-colors ${
            isDraggingOver ? 'border-blue-600 ring-2 ring-blue-500/20' : 'border-zinc-200'
          }`}
          style={{ minHeight: '560px' }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDraggingOver) setIsDraggingOver(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setIsDraggingOver(false);
          }}
          onDrop={handleDropImages}
        >
          {isDraggingOver && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-blue-50/90 border-2 border-dashed border-blue-500 rounded-xl">
              <div className="text-center space-y-1">
                <ImageIcon className="w-8 h-8 text-blue-600 mx-auto" />
                <p className="text-sm font-semibold text-blue-800">ছবি বা স্ক্রিনশট এখানে ছেড়ে দিন</p>
              </div>
            </div>
          )}

          <div className="flex-1 p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[560px] bg-zinc-50/50">
            {messages.map((msg) => {
              const msgExclusions = excludedPaths[msg.id] || {};
              const selectedCount = (msg.changes || []).filter((c) => !msgExclusions[c.path]).length;
              return (
                <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[94%] sm:max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed space-y-3 ${
                      msg.role === 'user'
                        ? 'bg-blue-700 text-white'
                        : 'bg-white border border-zinc-200 text-zinc-800'
                    }`}
                  >
                    {(() => {
                      const imgs =
                        msg.imageUrls && msg.imageUrls.length > 0
                          ? msg.imageUrls
                          : msg.imageUrl
                          ? [msg.imageUrl]
                          : [];
                      if (imgs.length === 0) return null;
                      return (
                        <div
                          className={`grid gap-2 ${
                            imgs.length === 1 ? 'grid-cols-1' : imgs.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
                          }`}
                        >
                          {imgs.map((url, idx) => (
                            <button
                              key={`${msg.id}-img-${idx}`}
                              type="button"
                              onClick={() => setPreviewImage(url)}
                              className="block overflow-hidden rounded-lg border border-black/10 bg-black/5 hover:opacity-90 transition-opacity"
                            >
                              <img
                                src={url}
                                alt={`Uploaded attachment ${idx + 1}`}
                                className={
                                  imgs.length === 1
                                    ? 'max-h-56 w-auto object-contain'
                                    : 'h-24 w-full object-cover'
                                }
                              />
                            </button>
                          ))}
                        </div>
                      );
                    })()}

                    <p className="whitespace-pre-wrap">{msg.text}</p>

                    {msg.inspectedFiles && msg.inspectedFiles.length > 0 && (
                      <p className="text-[11px] text-zinc-500 border-t border-zinc-100 pt-2 font-mono">
                        পরীক্ষিত ফাইল: {msg.inspectedFiles.join(', ')}
                      </p>
                    )}

                    {msg.role === 'assistant' && typeof msg.durationSec === 'number' && (
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-500">
                        <Clock className="w-3 h-3" />
                        সময় লেগেছে: {formatElapsedSec(msg.durationSec)}
                        {msg.aiProvider && (
                          <span className="text-zinc-600 font-sans font-semibold">
                            · {msg.aiProvider === 'groq' ? 'Groq Free' : msg.aiProvider === 'openrouter' ? 'OpenRouter Free' : 'Gemini'}
                          </span>
                        )}
                      </p>
                    )}

                    {msg.changes && msg.changes.length > 0 && (
                      <div className="border border-zinc-200 bg-zinc-50 rounded-lg p-3 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-zinc-900">
                            প্রস্তুত ফাইল পরিবর্তন ({selectedCount}/{msg.changes.length}টি নির্বাচিত):
                          </p>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <ShieldCheck className="w-3 h-3" />
                            সিনট্যাক্স ও সেফটি পাস
                          </span>
                        </div>

                        <div className="space-y-2">
                          {msg.changes.map((ch) => {
                            const diffKey = `${msg.id}:${ch.path}`;
                            const isExpanded = Boolean(expandedDiffs[diffKey]);
                            const isChecked = !msgExclusions[ch.path];
                            return (
                              <div key={ch.path} className="bg-white border border-zinc-200 rounded-lg p-2.5 space-y-1.5">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <label className="flex items-start gap-2 cursor-pointer min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      disabled={Boolean(msg.pushedUrl)}
                                      onChange={() => toggleFileSelection(msg.id, ch.path)}
                                      className="mt-0.5 rounded border-zinc-300 text-blue-700 focus:ring-blue-600"
                                    />
                                    <span className="font-mono font-medium text-blue-700 break-all">
                                      {ch.action === 'create' ? '+ নতুন: ' : '~ আপডেট: '}
                                      {ch.path}
                                    </span>
                                  </label>
                                  <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                                    {typeof ch.added === 'number' && (
                                      <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                                        +{ch.added}
                                      </span>
                                    )}
                                    {typeof ch.removed === 'number' && (
                                      <span className="text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">
                                        -{ch.removed}
                                      </span>
                                    )}
                                    {ch.astChecked && (
                                      <span className="text-zinc-500 border border-zinc-200 px-1.5 py-0.5 rounded">
                                        AST
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {ch.reason && <p className="text-zinc-600 pl-6">{ch.reason}</p>}
                                {ch.warnings && ch.warnings.length > 0 && (
                                  <p className="text-[11px] text-amber-700 pl-6">
                                    সতর্কতা: {ch.warnings.join(' · ')}
                                  </p>
                                )}

                                <div className="flex flex-wrap items-center gap-3 pl-6 pt-0.5">
                                  {ch.diffPreview && (
                                    <button
                                      type="button"
                                      onClick={() => toggleDiff(diffKey)}
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-700 hover:text-blue-700"
                                    >
                                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                      {isExpanded ? 'পরিবর্তন লুকান' : 'পরিবর্তন দেখুন (Diff)'}
                                    </button>
                                  )}
                                  {!msg.pushedUrl && (
                                    <button
                                      type="button"
                                      onClick={() => openProposedInEditor(ch, msg.commitMessage)}
                                      className="text-[11px] font-medium text-zinc-600 hover:text-blue-700 underline"
                                    >
                                      এডিটরে দেখুন
                                    </button>
                                  )}
                                </div>

                                {isExpanded && ch.diffPreview && <DiffPreviewBlock diffText={ch.diffPreview} />}
                              </div>
                            );
                          })}
                        </div>

                        {msg.pushedUrl ? (
                          <div className="flex flex-wrap items-center gap-3 text-emerald-700 font-medium pt-1">
                            <span>
                              GitHub-এ নিরাপদে পুশ সফলভাবে সম্পন্ন হয়েছে
                              {typeof msg.pushDurationSec === 'number' ? ` (${formatElapsedSec(msg.pushDurationSec)})` : ''}!
                            </span>
                            <a href={msg.pushedUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">
                              কমিট দেখুন <ExternalLink className="w-3 h-3" />
                            </a>
                            {msg.revertedUrl ? (
                              <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded">
                                <RotateCcw className="w-3 h-3" />
                                আগের অবস্থায় ফেরত নেওয়া হয়েছে
                              </span>
                            ) : (
                              msg.parentCommitSha && (
                                <button
                                  type="button"
                                  disabled={revertingMsgId === msg.id}
                                  onClick={() => void handleRevertPushFromChat(msg)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold disabled:opacity-60"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  {revertingMsgId === msg.id ? 'ফেরত যাচ্ছে...' : 'আগের অবস্থায় ফেরত যান (Undo)'}
                                </button>
                              )
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleApplyAndPushFromChat(msg)}
                            disabled={pushingMsgId === msg.id || selectedCount === 0}
                            className="w-full sm:w-auto px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-medium rounded-lg inline-flex items-center justify-center gap-1.5"
                          >
                            <UploadCloud className="w-4 h-4" />
                            {pushingMsgId === msg.id ? (
                              <span className="inline-flex items-center gap-1.5 font-mono">
                                পুশ হচ্ছে... {batchPushTimer.label}
                              </span>
                            ) : (
                              `হ্যাঁ, ${selectedCount}টি ফাইল GitHub-এ পুশ করুন`
                            )}
                          </button>
                        )}
                      </div>
                    )}

                    {msg.role === 'assistant' &&
                      (!msg.changes || msg.changes.length === 0) &&
                      msg.githubIssue && (
                        <div className="border border-amber-200 bg-amber-50 rounded-lg px-3 py-2 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                          <span>{msg.githubIssue}</span>
                          <button
                            type="button"
                            onClick={() => setMode('editor')}
                            className="px-2.5 py-1 bg-amber-700 hover:bg-amber-800 text-white font-medium rounded-md shrink-0"
                          >
                            ফাইল এডিটর খুলুন
                          </button>
                        </div>
                      )}

                    {msg.role === 'assistant' &&
                      !msg.id.startsWith('welcome') &&
                      !msg.id.startsWith('e-') &&
                      !msg.githubIssue &&
                      (!msg.changes || msg.changes.length === 0) &&
                      status?.githubConfigured && (
                        <button
                          type="button"
                          disabled={chatSending}
                          onClick={() =>
                            void handleSendChat(
                              'উপরের কাজের জন্য সরাসরি আসল ফাইল পড়ে নিরাপদ কোড প্যাচ ও GitHub Push বাটন তৈরি করে দাও।'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-[11px] font-semibold disabled:opacity-60"
                        >
                          <UploadCloud className="w-3.5 h-3.5" />
                          কোড আপডেট ও Push বাটন তৈরি করুন
                        </button>
                      )}
                  </div>
                </div>
              );
            })}
            {chatSending && (
              <div className="flex justify-start">
                <div className="bg-white border border-zinc-200 rounded-xl px-4 py-3 text-xs text-zinc-700 flex flex-wrap items-center gap-2">
                  <span>Gemini আপনার স্ক্রিনশট ও GitHub ফাইল পড়ে নিরাপদ কোড তৈরি ও সিনট্যাক্স যাচাই করছে...</span>
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                    <Clock className="w-3 h-3" />
                    {chatTimer.label}
                  </span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="p-3 sm:p-4 border-t border-zinc-200 bg-white space-y-2.5">
            {latestUnpushedMsg && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-blue-900">
                    আপডেট প্রস্তুত ({latestUnpushedSelectedCount}/{latestUnpushedMsg.changes?.length || 0}টি ফাইল)
                  </p>
                  <p className="text-[11px] text-blue-700 truncate max-w-[260px] sm:max-w-md">
                    {latestUnpushedMsg.commitMessage || 'Apply safe Gemini AI update'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleApplyAndPushFromChat(latestUnpushedMsg!)}
                  disabled={pushingMsgId === latestUnpushedMsg.id || latestUnpushedSelectedCount === 0}
                  className="w-full sm:w-auto px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <UploadCloud className="w-4 h-4" />
                  {pushingMsgId === latestUnpushedMsg.id ? (
                    <span className="font-mono">পুশ হচ্ছে... {batchPushTimer.label}</span>
                  ) : (
                    'GitHub-এ পুশ করুন'
                  )}
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={chatSending}
                  onClick={() => void handleSendChat(q)}
                  className="px-2.5 py-1 text-[11px] bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-md transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            {selectedImages.length > 0 && (
              <div className="p-2.5 bg-zinc-50 border border-zinc-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-700 font-medium">
                    সংযুক্ত স্ক্রিনশট/ছবি ({selectedImages.length}টি)
                    {status?.maxVisionImages && selectedImages.length > status.maxVisionImages
                      ? ` · প্রতি মেসেজে প্রথম ${status.maxVisionImages}টি সরাসরি বিশ্লেষণ হবে`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedImages([]);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-red-600 hover:text-red-700 font-medium"
                  >
                    সব মুছুন
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                  {selectedImages.map((imgUrl, idx) => (
                    <div key={`sel-${idx}`} className="relative w-14 h-14 shrink-0">
                      <img
                        src={imgUrl}
                        alt={`Preview ${idx + 1}`}
                        onClick={() => setPreviewImage(imgUrl)}
                        className="w-14 h-14 object-cover rounded border border-zinc-200 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove image ${idx + 1}`}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-900/85 hover:bg-red-600 text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {preparingImages && (
              <p className="text-[11px] text-blue-700">ছবিগুলো প্রস্তুত করা হচ্ছে...</p>
            )}

            <div className="flex gap-2 items-end">
              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                multiple
                onChange={(e) => void handleImageSelect(e, 'chat')}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={preparingImages}
                title="যত খুশি ছবি বা স্ক্রিনশট যোগ করুন (পেস্ট Ctrl+V বা ড্র্যাগ করলেও হবে)"
                className="relative p-2.5 border border-zinc-300 hover:bg-zinc-50 disabled:opacity-50 text-zinc-700 rounded-lg inline-flex items-center justify-center shrink-0"
              >
                <ImageIcon className="w-5 h-5 text-blue-600" />
                {selectedImages.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-700 text-white text-[10px] font-bold flex items-center justify-center">
                    {selectedImages.length}
                  </span>
                )}
              </button>

              <textarea
                rows={2}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onPaste={(e) => handlePasteImages(e, 'chat')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendChat();
                  }
                }}
                placeholder="সমস্যা লিখুন, নতুন ফিচার চাইুন বা স্ক্রিনশট পেস্ট (Ctrl+V) / আপলোড করুন..."
                className="flex-1 px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 resize-none"
              />
              <button
                type="button"
                onClick={() => void handleSendChat()}
                disabled={chatSending || preparingImages || (!chatInput.trim() && selectedImages.length === 0)}
                className="px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg inline-flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-4 h-4" />
                পাঠান
              </button>
            </div>
            <p className="text-[11px] text-zinc-500">
              টিপস: সরাসরি স্ক্রিনশট কপি করে মেসেজ বক্সে পেস্ট (Ctrl+V) করুন, ড্র্যাগ করে ছাড়ুন অথবা ছবির বাটনে ক্লিক করে একসাথে অনেক ছবি পাঠান।
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-zinc-200 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-zinc-200 flex gap-2">
              <input
                type="text"
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                placeholder="owner/repo"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono border border-zinc-300 rounded"
              />
              <button
                type="button"
                onClick={() => void loadRepo()}
                disabled={loadingTree}
                className="px-2.5 py-1.5 bg-blue-700 text-white text-xs rounded inline-flex items-center gap-1"
              >
                <FolderGit2 className="w-3.5 h-3.5" />
                {loadingTree ? (
                  <span className="font-mono">{repoLoadTimer.label}</span>
                ) : (
                  'লোড'
                )}
              </button>
            </div>
            <div className="p-3 border-b border-zinc-200 flex items-center gap-2">
              <Search className="w-4 h-4 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ফাইল খুঁজুন..."
                className="w-full text-xs focus:outline-none"
              />
            </div>
            <div className="p-2.5 border-b border-zinc-200 flex gap-2 bg-zinc-50">
              <input
                type="text"
                value={newFilePath}
                onChange={(e) => setNewFilePath(e.target.value)}
                placeholder="নতুন ফাইল (যেমন src/components/New.tsx)"
                className="flex-1 min-w-0 px-2 py-1 text-xs font-mono bg-white border border-zinc-300 rounded"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newFilePath.trim().replace(/^\/+/, '');
                  if (!clean) return;
                  setSelectedPath(clean);
                  setFileSha('');
                  setContent('');
                  setEditorDiffPreview('');
                  setEditorStats(null);
                  setCommitMessage(`Add ${clean}`);
                  setNewFilePath('');
                }}
                className="px-2.5 py-1 bg-zinc-900 text-white text-xs rounded"
              >
                নতুন
              </button>
            </div>
            <div className="max-h-[460px] overflow-y-auto divide-y divide-zinc-100">
              {filtered.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => void openFile(f.path)}
                  className={`w-full text-left px-3 py-2 text-xs font-mono flex items-center justify-between gap-2 ${
                    selectedPath === f.path ? 'bg-blue-50 text-blue-700 font-medium' : 'text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <span className="truncate">{f.path}</span>
                  <span className="text-[10px] text-zinc-400 shrink-0">
                    {f.size < 1024 ? `${f.size}B` : `${(f.size / 1024).toFixed(1)}K`}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-mono font-medium text-zinc-900 truncate">
                {selectedPath || 'বাম পাশ থেকে ফাইল নির্বাচন করুন বা নতুন ফাইল তৈরি করুন'}
              </p>
              {editorStats && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono">
                  <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">+{editorStats.added}</span>
                  <span className="text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded">-{editorStats.removed}</span>
                </span>
              )}
            </div>

            {editorImages.length > 0 && (
              <div className="flex flex-wrap gap-2 p-2 bg-zinc-50 border border-zinc-200 rounded-lg">
                {editorImages.map((imgUrl, idx) => (
                  <div key={`ed-img-${idx}`} className="relative w-12 h-12 shrink-0">
                    <img
                      src={imgUrl}
                      alt={`Editor attachment ${idx + 1}`}
                      onClick={() => setPreviewImage(imgUrl)}
                      className="w-12 h-12 object-cover rounded border border-zinc-200 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setEditorImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-zinc-900 text-white flex items-center justify-center"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="file"
                ref={editorFileInputRef}
                accept="image/*"
                multiple
                onChange={(e) => void handleImageSelect(e, 'editor')}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => editorFileInputRef.current?.click()}
                disabled={!selectedPath || preparingImages}
                title="স্ক্রিনশট বা ছবি যোগ করুন"
                className="relative px-2.5 py-2 border border-zinc-300 hover:bg-zinc-50 disabled:opacity-50 rounded-lg shrink-0"
              >
                <ImageIcon className="w-4 h-4 text-blue-600" />
                {editorImages.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-blue-700 text-white text-[9px] font-bold flex items-center justify-center">
                    {editorImages.length}
                  </span>
                )}
              </button>
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onPaste={(e) => handlePasteImages(e, 'editor')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleManualAiEdit();
                  }
                }}
                disabled={!selectedPath || aiEditing}
                placeholder="Gemini-কে বলুন এই ফাইলে কী বদলাতে হবে (বা স্ক্রিনশট পেস্ট করুন)..."
                className="flex-1 px-3 py-2 text-xs bg-zinc-50 border border-zinc-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => void handleManualAiEdit()}
                disabled={!selectedPath || aiEditing || (!aiPrompt.trim() && editorImages.length === 0)}
                className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white text-xs rounded-lg inline-flex items-center gap-1 shrink-0"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {aiEditing ? (
                  <span className="font-mono">এডিট... {editorAiTimer.label}</span>
                ) : (
                  'AI এডিট'
                )}
              </button>
            </div>

            {editorDiffPreview && (
              <div className="border border-zinc-200 rounded-lg p-2 bg-zinc-50">
                <p className="text-[11px] font-semibold text-zinc-700">সর্বশেষ AI পরিবর্তনের সারসংক্ষেপ:</p>
                <DiffPreviewBlock diffText={editorDiffPreview} />
              </div>
            )}

            {loadingFile ? (
              <div className="h-72 bg-zinc-100 rounded-lg animate-pulse" />
            ) : (
              <textarea
                rows={16}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                disabled={!selectedPath}
                spellCheck={false}
                className="w-full p-3 text-xs font-mono bg-zinc-950 text-zinc-100 rounded-lg resize-y"
              />
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                disabled={!selectedPath}
                placeholder="কমিট বার্তা..."
                className="flex-1 px-3 py-2 text-xs border border-zinc-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => void handleManualPush()}
                disabled={!selectedPath || pushing}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                {pushing ? (
                  <span className="font-mono">পুশ... {editorPushTimer.label}</span>
                ) : (
                  'GitHub-এ পুশ'
                )}
              </button>
            </div>
            {commitUrl && (
              <a href={commitUrl} target="_blank" rel="noreferrer" className="text-xs text-emerald-700 underline inline-flex items-center gap-1">
                GitHub কমিট দেখুন <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            aria-label="Close image preview"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImage}
            alt="Full preview"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
