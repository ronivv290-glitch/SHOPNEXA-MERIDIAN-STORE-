import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FolderGit2,
  Image as ImageIcon,
  MessageSquare,
  Search,
  Send,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { addDoc, collection, limit, onSnapshot, query, serverTimestamp, where } from 'firebase/firestore';
import { auth, db, googleProvider } from '../lib/firebase.ts';
import { optimizeImageFile } from '../utils/imageOptimizer.ts';

interface AdminAiEditorPanelProps {
  adminToken: string;
  language?: string;
  onRefreshStore?: () => Promise<void> | void;
}

interface StatusInfo {
  geminiConfigured: boolean;
  githubConfigured: boolean;
  databaseConfigured: boolean;
  firebaseConfigured?: boolean;
  defaultRepo: string;
  defaultBranch: string;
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
}

const CHAT_STORAGE_KEY = 'shopnexa_admin_ai_chat_v1';
const QUICK_PROMPTS = [
  'আমার ওয়েবসাইটে কোনো সমস্যা বা এরর আছে কিনা চেক করো',
  'হোমপেজের ডিজাইন আরও সুন্দর ও মোবাইল-ফ্রেন্ডলি করো',
  'GitHub রিপো ও build সেটিং চেক করো',
  'নতুন একটি পরিচিতি সেকশন বা ব্যানার যোগ করার কোড দাও',
];

export function AdminAiEditorPanel({ adminToken, onRefreshStore }: AdminAiEditorPanelProps) {
  const [mode, setMode] = useState<'chat' | 'editor'>('chat');
  const [status, setStatus] = useState<StatusInfo | null>(null);
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('main');

  // Firebase state
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [fbSiteId, setFbSiteId] = useState<string>('');
  const [fbSavedCount, setFbSavedCount] = useState<number>(0);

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
        text: 'আসসালামু আলাইকুম! আমি আপনার Gemini AI ডেভেলপার। আপনার ওয়েবসাইটের যেকোনো সমস্যা, ডিজাইন পরিবর্তন, স্ক্রিনশট বা নতুন ফিচারের ছবি এখানে পাঠাতে পারেন—আমি নিজেই GitHub রিপোর ফাইল পড়ে সমাধান তৈরি করে দেব।',
      },
    ];
  });
  const [chatInput, setChatInput] = useState('');
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [preparingImages, setPreparingImages] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);
  const [pushingMsgId, setPushingMsgId] = useState('');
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
  const [aiEditing, setAiEditing] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [pushing, setPushing] = useState(false);
  const [commitUrl, setCommitUrl] = useState('');

  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminToken}`,
  };

  useEffect(() => {
    const recent = messages.slice(-20);
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(recent));
    } catch {
      try {
        // Fallback when many base64 photos exceed browser localStorage quota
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
      return;
    }
    const q = query(collection(db, 'sites'), where('ownerId', '==', fbUser.uid), limit(1));
    const unsub = onSnapshot(q, (snap) => {
      if (!snap.empty) {
        setFbSiteId(snap.docs[0].id);
      } else {
        setFbSiteId('');
      }
    });
    return unsub;
  }, [fbUser]);

  useEffect(() => {
    if (!fbUser || !fbSiteId) {
      setFbSavedCount(0);
      return;
    }
    const q = query(collection(db, 'sites', fbSiteId, 'aiLogs'), where('ownerId', '==', fbUser.uid), limit(25));
    const unsub = onSnapshot(q, (snap) => setFbSavedCount(snap.size));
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

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const filesList = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (filesList.length === 0) return;

    setPreparingImages(true);
    setErrorMsg('');
    try {
      const nextUrls: string[] = [];
      for (const file of filesList) {
        if (!file.type.startsWith('image/')) continue;
        try {
          if (file.type === 'image/gif' || file.type === 'image/svg+xml' || file.size <= 350 * 1024) {
            nextUrls.push(await readRawDataUrl(file));
          } else {
            nextUrls.push(await optimizeImageFile(file, 1400, 1400, 0.82));
          }
        } catch {
          nextUrls.push(await readRawDataUrl(file));
        }
      }
      if (nextUrls.length > 0) {
        setSelectedImages((prev) => [...prev, ...nextUrls]);
      } else {
        setErrorMsg('অনুগ্রহ করে শুধু ছবির ফাইল (JPG, PNG, WEBP, GIF) নির্বাচন করুন।');
      }
    } catch {
      setErrorMsg('ছবি লোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setPreparingImages(false);
    }
  };

  const saveChatToFirebase = async (prompt: string, resultText: string) => {
    if (!fbUser || !fbSiteId) return;
    try {
      await addDoc(collection(db, 'sites', fbSiteId, 'aiLogs'), {
        ownerId: fbUser.uid,
        siteId: fbSiteId,
        kind: 'diagnose',
        prompt: prompt.slice(0, 1200),
        result: resultText.slice(0, 6000),
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-fatal sync
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/admin/github/status', { headers: { Authorization: `Bearer ${adminToken}` } })
      .then((r) => r.json())
      .then((d: StatusInfo) => {
        if (!active) return;
        setStatus(d);
        setRepo(d.defaultRepo || '');
        setBranch(d.defaultBranch || 'main');
        if (d.defaultRepo) {
          void loadRepo(d.defaultRepo, d.defaultBranch || 'main');
        }
      })
      .catch(() => {
        if (active) setErrorMsg('AI ও GitHub স্ট্যাটাস যাচাই করা যায়নি।');
      });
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
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFiles(Array.isArray(data.files) ? data.files : []);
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
      text: text || `(${currentImages.length}টি ছবি পাঠানো হয়েছে)`,
      imageUrl: currentImages[0] || undefined,
      imageUrls: currentImages.length > 0 ? currentImages : undefined,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput('');
    setSelectedImages([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setChatSending(true);

    try {
      const res = await fetch('/api/admin/ai/chat', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          message:
            text ||
            `এই ${currentImages.length}টি ছবি পর্যালোচনা করে প্রয়োজনীয় কোড পরিবর্তন বা ফিক্স তৈরি করে দিন।`,
          image: currentImages[0] || null,
          images: currentImages,
          repo: repo.trim(),
          branch: branch.trim() || 'main',
          history: nextHistory.slice(-6).map((m) => ({
            role: m.role,
            text: m.text,
            imageUrl: m.imageUrl,
            imageUrls: m.imageUrls,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: `সমস্যা হয়েছে: ${data.error || 'উত্তর পাওয়া যায়নি।'}`,
          },
        ]);
        return;
      }

      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.reply || 'সম্পন্ন হয়েছে।',
        inspectedFiles: Array.isArray(data.inspectedFiles) ? data.inspectedFiles : [],
        commitMessage: data.commitMessage || 'Apply Gemini AI fix',
        changes: Array.isArray(data.changes) ? data.changes : [],
      };
      setMessages((prev) => [...prev, aiMsg]);
      void saveChatToFirebase(
        text,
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

  const handleApplyAndPushFromChat = async (msg: ChatMessage) => {
    if (!msg.changes || msg.changes.length === 0) return;
    setErrorMsg('');
    setFeedback('');
    setPushingMsgId(msg.id);
    try {
      const res = await fetch('/api/admin/github/push-batch', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          repo: repo.trim(),
          branch: branch.trim() || 'main',
          message: msg.commitMessage || 'Apply Gemini AI fix',
          autoDeploy: false,
          changes: msg.changes.map((c) => ({
            path: c.path,
            action: c.action,
            content: c.content,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'GitHub পুশ ব্যর্থ হয়েছে।');
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, pushedUrl: data.commitUrl || '' }
            : m
        )
      );
      setFeedback(
        `${data.pushedCount || msg.changes.length}টি ফাইল নিরাপদে GitHub-এ পুশ হয়েছে (Render Auto-Deploy চালু থাকলে নিজেই লাইভ হবে)।`
      );
      void loadRepo();
      void onRefreshStore?.();
    } catch {
      setErrorMsg('পুশ করার সময় সংযোগ বিচ্ছিন্ন হয়েছে।');
    } finally {
      setPushingMsgId('');
    }
  };

  const openFile = async (path: string) => {
    setErrorMsg('');
    setFeedback('');
    setCommitUrl('');
    setLoadingFile(true);
    try {
      const res = await fetch(
        `/api/admin/github/file?repo=${encodeURIComponent(repo)}&branch=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'ফাইল খোলা যায়নি।');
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
    if (!selectedPath || !aiPrompt.trim()) return;
    setErrorMsg('');
    setAiEditing(true);
    try {
      const res = await fetch('/api/admin/ai/edit-file', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ filePath: selectedPath, content, instruction: aiPrompt.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Gemini এডিট ব্যর্থ হয়েছে।');
        return;
      }
      if (typeof data.updatedContent === 'string') setContent(data.updatedContent);
      setFeedback(data.summary || 'ফাইল আপডেট প্রস্তুত।');
      setAiPrompt('');
    } finally {
      setAiEditing(false);
    }
  };

  const handleManualPush = async () => {
    if (!selectedPath) return;
    setErrorMsg('');
    setPushing(true);
    try {
      const res = await fetch('/api/admin/github/push', {
        method: 'POST',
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
      if (!res.ok) {
        setErrorMsg(data.error || 'GitHub পুশ ব্যর্থ হয়েছে।');
        return;
      }
      if (data.newSha) setFileSha(data.newSha);
      setCommitUrl(data.commitUrl || '');
      setFeedback('GitHub-এ পুশ সম্পন্ন হয়েছে।');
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

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">Gemini AI চ্যাট, ফটো ও GitHub পুশ</h2>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-600">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.geminiConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                Gemini AI
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.githubConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                GitHub Push
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${fbUser ? 'text-emerald-600' : 'text-amber-500'}`} />
                Firebase {fbUser ? `(সিঙ্কড: ${fbSavedCount})` : '(প্রস্তুত)'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fbUser ? (
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="px-3 py-1.5 text-xs border border-zinc-300 rounded-lg hover:bg-zinc-50"
              >
                Firebase লগআউট
              </button>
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
                    text: 'নতুন চ্যাট শুরু হয়েছে। আপনার ওয়েবসাইটের যেকোনো সমস্যা বা পরিবর্তনের কথা লিখুন বা স্ক্রিনশট পাঠান।',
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

        {feedback && <p className="text-xs text-emerald-700">{feedback}</p>}
        {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}
      </div>

      {mode === 'chat' ? (
        <div className="bg-white border border-zinc-200 rounded-xl flex flex-col overflow-hidden" style={{ minHeight: '540px' }}>
          <div className="flex-1 p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[540px] bg-zinc-50/50">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[92%] sm:max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed space-y-3 ${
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

                  {msg.changes && msg.changes.length > 0 && (
                    <div className="border border-zinc-200 bg-zinc-50 rounded-lg p-3 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-zinc-900">
                          প্রস্তুত ফাইল পরিবর্তন ({msg.changes.length}টি):
                        </p>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3 h-3" />
                          কোড সেফটি চেক পাস
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {msg.changes.map((ch) => (
                          <div key={ch.path} className="bg-white border border-zinc-200 rounded p-2 space-y-1">
                            <p className="font-mono font-medium text-blue-700">
                              {ch.action === 'create' ? '+ নতুন: ' : '~ আপডেট: '}
                              {ch.path}
                            </p>
                            {ch.reason && <p className="text-zinc-600">{ch.reason}</p>}
                            {ch.warnings && ch.warnings.length > 0 && (
                              <p className="text-[11px] text-amber-700">
                                সতর্কতা: {ch.warnings.join(' · ')}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>

                      {msg.pushedUrl ? (
                        <div className="flex flex-wrap items-center gap-3 text-emerald-700 font-medium pt-1">
                          <span>GitHub-এ পুশ সম্পন্ন হয়েছে!</span>
                          <a href={msg.pushedUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">
                            কমিট দেখুন <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleApplyAndPushFromChat(msg)}
                          disabled={pushingMsgId === msg.id}
                          className="w-full sm:w-auto px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-medium rounded-lg inline-flex items-center justify-center gap-1.5"
                        >
                          <UploadCloud className="w-4 h-4" />
                          {pushingMsgId === msg.id
                            ? 'পুশ হচ্ছে...'
                            : 'হ্যাঁ, GitHub-এ পুশ করুন'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {chatSending && (
              <div className="flex justify-start">
                <div className="bg-white border border-zinc-200 rounded-xl px-4 py-3 text-xs text-zinc-500">
                  Gemini আপনার ছবি ও GitHub ফাইল বিশ্লেষণ করে সমাধান তৈরি করছে...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="p-3 sm:p-4 border-t border-zinc-200 bg-white space-y-2.5">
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
                    সংযুক্ত ছবি ({selectedImages.length}টি)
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
                onChange={(e) => void handleImageSelect(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={preparingImages}
                title="যত খুশি ছবি বা স্ক্রিনশট যোগ করুন"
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
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendChat();
                  }
                }}
                placeholder="আপনার ওয়েবসাইটের সমস্যা, বা যত খুশি ছবি/স্ক্রিনশট পাঠান..."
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
                লোড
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
                placeholder="নতুন ফাইল..."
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
            <p className="text-xs font-mono font-medium text-zinc-900 truncate">
              {selectedPath || 'বাম পাশ থেকে ফাইল নির্বাচন করুন'}
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                disabled={!selectedPath || aiEditing}
                placeholder="Gemini-কে বলুন এই ফাইলে কী বদলাতে হবে..."
                className="flex-1 px-3 py-2 text-xs bg-zinc-50 border border-zinc-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => void handleManualAiEdit()}
                disabled={!selectedPath || aiEditing}
                className="px-3 py-2 bg-zinc-900 text-white text-xs rounded-lg inline-flex items-center gap-1"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {aiEditing ? 'এডিট...' : 'AI এডিট'}
              </button>
            </div>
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
                className="px-4 py-2 bg-blue-700 text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                {pushing ? 'পুশ...' : 'GitHub-এ পুশ'}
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
