import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, ExternalLink, MessageSquare, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';

export default function StudentLine({ user, onUserUpdated }) {
  const [bindInfo, setBindInfo] = useState(null);
  const [copied, setCopied] = useState(false);
  const [unbinding, setUnbinding] = useState(false);

  const fetchToken = async () => {
    try {
      const data = await apiFetch('/line/bind-token', { method: 'POST' });
      setBindInfo(data);
    } catch (err) {
      alert(err.message);
    }
  };

  useEffect(() => {
    if (!user.lineBound) {
      fetchToken();
    }
  }, [user.lineBound]);

  const handleCopy = () => {
    if (!bindInfo?.token) return;
    navigator.clipboard.writeText(bindInfo.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleUnbind = async () => {
    if (!confirm('確定要解除 LINE 帳號綁定嗎？')) return;
    setUnbinding(true);
    try {
      await apiFetch('/line/bind', { method: 'DELETE' });
      onUserUpdated({ ...user, lineBound: false });
      await fetchToken();
    } catch (err) {
      alert(err.message);
    } finally {
      setUnbinding(false);
    }
  };

  const lineAppUrl = bindInfo?.botBasicId
    ? `https://line.me/R/oaMessage/${bindInfo.botBasicId}/?BIND:${bindInfo.token}`
    : null;

  return (
    <div className="max-w-2xl space-y-6">
      <div className="p-6 rounded-2xl bg-black/40 border border-white/10 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-400" />
            <h1 className="text-lg font-bold text-white">LINE 官方帳號綁定</h1>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold ${
              user.lineBound ? 'bg-emerald-500/20 text-emerald-300' : 'bg-stone-500/20 text-stone-400'
            }`}
          >
            {user.lineBound ? '已綁定' : '尚未綁定'}
          </span>
        </div>

        {user.lineBound ? (
          <div className="space-y-4 pt-2">
            <p className="text-xs text-stone-300 leading-relaxed">
              您的 FocusFlow 帳號目前已與 LINE 連結！在手機 LINE 聊天室中輸入「切換課程」即可選課，隨後輸入問題就能即時獲得解答。
            </p>
            <button
              onClick={handleUnbind}
              disabled={unbinding}
              className="px-4 py-2 rounded-xl bg-rose-950 hover:bg-rose-900 border border-rose-500/40 text-xs font-medium text-rose-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> 解除 LINE 綁定
            </button>
          </div>
        ) : (
          <div className="space-y-6 pt-2">
            <div className="grid sm:grid-cols-2 gap-6 items-center">
              <div className="space-y-3">
                <div className="text-xs font-bold text-orange-400">三步驟輕鬆完成：</div>
                <ol className="text-xs text-stone-300 space-y-2 list-decimal list-inside leading-relaxed">
                  <li>加入 FocusFlow LINE 官方帳號</li>
                  <li>複製下方專屬 10 分鐘一次性綁定碼</li>
                  <li>直接貼到 LINE 聊天室發送完成！</li>
                </ol>
                {lineAppUrl && (
                  <a
                    href={lineAppUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-950/50 transition"
                  >
                    在手機上開啟 LINE 自動帶入 <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {bindInfo?.botBasicId && (
                <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl">
                  <QRCodeSVG value={lineAppUrl || ''} size={150} />
                  <span className="text-[11px] text-stone-700 mt-2 font-medium">手機相機掃描快速加好友</span>
                </div>
              )}
            </div>

            {bindInfo && (
              <div className="p-4 rounded-xl bg-black/60 border border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-stone-400 mb-0.5">一次性綁定碼（10 分鐘內有效）：</div>
                  <div className="font-mono text-xs text-orange-300 truncate">{bindInfo.token}</div>
                </div>
                <button
                  onClick={handleCopy}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copied ? '已複製' : '複製'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}