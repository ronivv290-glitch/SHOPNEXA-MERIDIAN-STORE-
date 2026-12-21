import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FolderGit2,
  Rocket,
  Search,
  UploadCloud,
  Wand2,
} from 'lucide-react';

interface AdminAiEditorPanelProps {
  adminToken: string;
  language?: string;
  onRefreshStore?: () => Promise<void> | void;
}

interface StatusInfo {
  geminiConfigured: boolean;
  githubConfigured: boolean;
  renderHookConfigured: boolean;
  databaseConfigured: boolean;
  defaultRepo: string;
  defaultBranch: string;
}

interface RepoFile {
  path: string;
  size: number;
}

export function AdminAiEditorPanel({ adminToken, onRefreshStore }: AdminAiEditorPanelProps) {
  const [status, setStatus] = useState<StatusInfo | null>(null);
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('main');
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
  const [autoDeploy, setAutoDeploy] = useState(true);
  const [pushing, setPushing] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [commitUrl, setCommitUrl] = useState('');

  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminToken}`,
  };

  const loadRepo = async (repoOverride?: string, branchOverride?: string) => {
    const targetRepo = (repoOverride ?? repo).trim();
    const targetBranch = (branchOverride ?? branch).trim() || 'main';
    setErrorMsg('');
    setFeedback('');
    setLoadingTree(true);
    try {
      const res = await fetch(
        `/api/admin/github/files?repo=${encodeURIComponent(targetRepo)}&branch=${encodeURIComponent(targetBranch)}`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'রিপো ফাইল লোড হয়নি।');
        return;
      }
      setFiles(Array.isArray(data.files) ? data.files : []);
      setFeedback(`${data.owner}/${data.repo} (${data.branch}) থেকে ${(data.files || []).length}টি ফাইল লোড হয়েছে।`);
    } catch {
      setErrorMsg('সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setLoadingTree(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/admin/github/status', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => r.json())
      .then((d: StatusInfo) => {
        if (!active) return;
        setStatus(d);
        setRepo(d.defaultRepo || '');
        setBranch(d.defaultBranch || 'main');
        setAutoDeploy(Boolean(d.renderHookConfigured));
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
    } catch {
      setErrorMsg('ফাইল লোড ব্যর্থ হয়েছে।');
    } finally {
      setLoadingFile(false);
    }
  };

  const handleAiEdit = async () => {
    if (!selectedPath) {
      setErrorMsg('আগে বাম পাশ থেকে একটি ফাইল নির্বাচন করুন।');
      return;
    }
    if (!aiPrompt.trim()) {
      setErrorMsg('Gemini কী পরিবর্তন করবে তা লিখুন।');
      return;
    }
    setErrorMsg('');
    setFeedback('');
    setAiEditing(true);
    try {
      const res = await fetch('/api/admin/ai/edit-file', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          filePath: selectedPath,
          content,
          instruction: aiPrompt.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Gemini এডিট করতে পারেনি।');
        return;
      }
      if (typeof data.updatedContent === 'string') {
        setContent(data.updatedContent);
      }
      setFeedback(data.summary ? `AI আপডেট প্রস্তুত: ${data.summary}` : 'AI আপডেট প্রস্তুত।');
      setAiPrompt('');
    } catch {
      setErrorMsg('AI সার্ভার সংযোগ ব্যর্থ হয়েছে।');
    } finally {
      setAiEditing(false);
    }
  };

  const handlePush = async () => {
    if (!selectedPath) {
      setErrorMsg('কোনো ফাইল নির্বাচিত নয়।');
      return;
    }
    setErrorMsg('');
    setFeedback('');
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
          autoDeploy,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'GitHub পুশ ব্যর্থ হয়েছে।');
        return;
      }
      if (data.newSha) setFileSha(data.newSha);
      setCommitUrl(data.commitUrl || '');
      setFeedback(
        data.deployTriggered
          ? 'GitHub-এ পুশ হয়েছে এবং Render লাইভ ডিপ্লয় শুরু হয়েছে!'
          : 'ফাইলটি GitHub-এ সফলভাবে পুশ হয়েছে।'
      );
      void onRefreshStore?.();
    } catch {
      setErrorMsg('GitHub পুশ ব্যর্থ হয়েছে।');
    } finally {
      setPushing(false);
    }
  };

  const handleDeploy = async () => {
    setErrorMsg('');
    setFeedback('');
    setDeploying(true);
    try {
      const res = await fetch('/api/admin/render/deploy', {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Render ডিপ্লয় শুরু হয়নি।');
        return;
      }
      setFeedback('Render ডিপ্লয় সফলভাবে শুরু হয়েছে (২–৩ মিনিটের মধ্যে লাইভ হবে)।');
    } catch {
      setErrorMsg('Render ডিপ্লয় ব্যর্থ হয়েছে।');
    } finally {
      setDeploying(false);
    }
  };

  const filtered = files.filter((f) => f.path.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="space-y-5">
      <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">Gemini AI, GitHub Push ও Render Deploy</h2>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-600">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.geminiConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                Gemini AI: {status?.geminiConfigured ? 'চালু' : 'সেট নেই'}
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.githubConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                GitHub: {status?.githubConfigured ? 'চালু' : 'সেট নেই'}
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.renderHookConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                Render Hook: {status?.renderHookConfigured ? 'চালু' : 'সেট নেই'}
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className={`w-3.5 h-3.5 ${status?.databaseConfigured ? 'text-emerald-600' : 'text-zinc-400'}`} />
                Database: {status?.databaseConfigured ? 'সংযুক্ত' : 'সেট নেই'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleDeploy()}
            disabled={deploying}
            className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
          >
            <Rocket className="w-3.5 h-3.5" />
            {deploying ? 'ডিপ্লয় চলছে...' : 'Render ডিপ্লয়'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <input
            type="text"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            placeholder="owner/repo অথবা GitHub URL"
            className="md:col-span-7 px-3 py-2 text-xs font-mono border border-zinc-300 rounded-lg"
          />
          <input
            type="text"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="main"
            className="md:col-span-3 px-3 py-2 text-xs font-mono border border-zinc-300 rounded-lg"
          />
          <button
            type="button"
            onClick={() => void loadRepo()}
            disabled={loadingTree}
            className="md:col-span-2 px-3 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5"
          >
            <FolderGit2 className="w-3.5 h-3.5" />
            {loadingTree ? 'লোড...' : 'ফাইল লোড'}
          </button>
        </div>

        {feedback && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-emerald-700">
            <span>{feedback}</span>
            {commitUrl && (
              <a href={commitUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline font-medium">
                GitHub কমিট দেখুন <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
        {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 bg-white border border-zinc-200 rounded-xl overflow-hidden">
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
              placeholder="নতুন ফাইল (যেমন: src/New.tsx)"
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
          <div className="max-h-[480px] overflow-y-auto divide-y divide-zinc-100">
            {filtered.length === 0 ? (
              <p className="p-4 text-xs text-zinc-500">কোনো ফাইল পাওয়া যায়নি।</p>
            ) : (
              filtered.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => void openFile(f.path)}
                  className={`w-full text-left px-3 py-2 text-xs font-mono flex items-center justify-between gap-2 ${
                    selectedPath === f.path ? 'bg-blue-50 text-blue-700 font-medium' : 'text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    {f.path}
                  </span>
                  <span className="text-[10px] text-zinc-400 shrink-0">
                    {f.size < 1024 ? `${f.size}B` : `${(f.size / 1024).toFixed(1)}K`}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-zinc-200 rounded-xl p-4 space-y-3">
          <p className="text-xs font-mono font-medium text-zinc-900 truncate">
            {selectedPath || 'বাম পাশ থেকে একটি ফাইল নির্বাচন করুন'}
          </p>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              disabled={!selectedPath || aiEditing}
              placeholder="Gemini AI-কে বলুন এই ফাইলে কী এডিট করতে হবে..."
              className="flex-1 px-3 py-2 text-xs bg-zinc-50 border border-zinc-300 rounded-lg"
            />
            <button
              type="button"
              onClick={() => void handleAiEdit()}
              disabled={!selectedPath || aiEditing}
              className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5" />
              {aiEditing ? 'এডিট হচ্ছে...' : 'Gemini দিয়ে এডিট'}
            </button>
          </div>

          {loadingFile ? (
            <div className="h-80 bg-zinc-100 rounded-lg animate-pulse" />
          ) : (
            <textarea
              rows={18}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={!selectedPath}
              spellCheck={false}
              className="w-full p-3 text-xs font-mono bg-zinc-950 text-zinc-100 rounded-lg leading-relaxed resize-y"
            />
          )}

          <div className="pt-2 border-t border-zinc-200 space-y-2">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoDeploy}
                onChange={(e) => setAutoDeploy(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300"
              />
              <span>পুশ করার সাথে সাথে Render লাইভ ডিপ্লয় চালু করুন</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                disabled={!selectedPath}
                placeholder="GitHub কমিট বার্তা..."
                className="flex-1 px-3 py-2 text-xs border border-zinc-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => void handlePush()}
                disabled={!selectedPath || pushing}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                {pushing ? 'পুশ হচ্ছে...' : autoDeploy ? 'পুশ ও ডিপ্লয় করুন' : 'GitHub-এ পুশ করুন'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
