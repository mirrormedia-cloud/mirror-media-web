import React, { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Cookie, Upload, RefreshCw, Trash2, Loader2, CheckCircle2, AlertTriangle, ChevronDown } from 'lucide-react';
import { auto_post_service, YtCookiesInfo } from '../../../services/auto_post_service';
import { useConfirm } from '../../../components/ui/ConfirmDialog';

/**
 * YouTube cookies.txt for the downloader. YouTube blocks server IPs with a
 * "confirm you're not a bot" check; logged-in cookies get past it. Cookies
 * expire every few weeks → "Change file" replaces them.
 */
export const YtCookiesCard: React.FC<{
    cookies: YtCookiesInfo | null;
    on_change: (next: YtCookiesInfo) => void;
}> = ({ cookies, on_change }) => {
    const confirm = useConfirm();
    const input_ref = useRef<HTMLInputElement>(null);
    const [busy, set_busy] = useState<'upload' | 'delete' | null>(null);
    const [show_help, set_show_help] = useState(false);

    const info = cookies?.uploaded ? cookies : null;
    const expired = info?.status === 'expired';

    async function on_file(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > 512 * 1024) { toast.error('File too large (max 512 KB)'); return; }
        set_busy('upload');
        try {
            const res = await auto_post_service.upload_cookies(file);
            if (res.success && res.data) {
                on_change(res.data);
                toast.success(res.message || 'Cookies file uploaded');
            } else {
                toast.error(res.message || 'Upload failed');
            }
        } catch (err: any) {
            toast.error(err?.message ?? 'Upload failed');
        } finally {
            set_busy(null);
        }
    }

    async function on_delete() {
        const ok = await confirm({
            title: 'Remove cookies file?',
            message: 'Downloads on the server will likely be blocked by YouTube again until you upload a new file.',
            confirm_label: 'Remove',
            danger: true,
        });
        if (!ok) return;
        set_busy('delete');
        try {
            const res = await auto_post_service.delete_cookies();
            if (res.success && res.data) { on_change(res.data); toast.success('Cookies file removed'); }
        } catch (err: any) {
            toast.error(err?.message ?? 'Remove failed');
        } finally {
            set_busy(null);
        }
    }

    const border = !info ? 'border-amber-500/30 bg-amber-500/5'
        : expired ? 'border-red-500/40 bg-red-500/5'
        : 'border-border-subtle bg-bg-surface';

    return (
        <div className={`rounded-xl border p-5 space-y-3 ${border}`}>
            <input ref={input_ref} type="file" accept=".txt,text/plain" className="hidden" onChange={on_file} />

            <div className="flex flex-wrap items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-500/10 flex items-center justify-center shrink-0">
                    <Cookie size={20} className="text-orange-400" />
                </div>
                <div className="flex-1 min-w-0">
                    <p className="font-semibold text-text-main flex items-center gap-2">
                        YouTube cookies
                        {info && !expired && <span className="flex items-center gap-1 text-xs font-medium text-emerald-400"><CheckCircle2 size={13} /> Active</span>}
                        {expired && <span className="flex items-center gap-1 text-xs font-medium text-red-400"><AlertTriangle size={13} /> Expired</span>}
                    </p>
                    <p className="text-xs text-text-muted">
                        {!info && 'Not uploaded — the server may get blocked by YouTube\'s "not a bot" check.'}
                        {info && !expired && (
                            <>
                                {info.file_name} · uploaded {new Date(info.uploaded_at).toLocaleString()} · {info.cookie_count} cookies
                                {info.expires_at && <> · valid until {new Date(info.expires_at).toLocaleDateString()}</>}
                            </>
                        )}
                        {expired && `${info?.expired_reason ?? 'YouTube rejected these cookies'} — upload a new file.`}
                    </p>
                </div>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => input_ref.current?.click()}
                        disabled={!!busy}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium disabled:opacity-50 ${expired || !info
                            ? 'bg-red-500 hover:bg-red-600 text-white'
                            : 'border border-border-subtle text-text-main hover:bg-text-muted/10'}`}
                    >
                        {busy === 'upload' ? <Loader2 size={14} className="animate-spin" /> : info ? <RefreshCw size={14} /> : <Upload size={14} />}
                        {info ? 'Change file' : 'Upload cookies file'}
                    </button>
                    {info && (
                        <button
                            type="button"
                            onClick={on_delete}
                            disabled={!!busy}
                            title="Remove cookies file"
                            className="p-2 rounded-xl border border-border-subtle text-text-muted hover:text-red-400 disabled:opacity-50"
                        >
                            {busy === 'delete' ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        </button>
                    )}
                </div>
            </div>

            <button type="button" onClick={() => set_show_help(v => !v)} className="flex items-center gap-1 text-xs text-text-muted hover:text-text-main">
                <ChevronDown size={12} className={`transition-transform ${show_help ? 'rotate-180' : ''}`} />
                How do I get the cookies file?
            </button>
            {show_help && (
                <ol className="list-decimal pl-5 space-y-1 text-xs text-text-muted">
                    <li>Install the <b>"Get cookies.txt LOCALLY"</b> Chrome extension and enable <b>Allow in Incognito</b>.</li>
                    <li>Open an <b>Incognito window</b> and sign in to YouTube — use a spare Google account, not your main one.</li>
                    <li>On youtube.com click the extension → format <b>Netscape</b> → <b>Export</b>.</li>
                    <li><b>Close the Incognito window right away</b> (using it further makes YouTube rotate the cookies).</li>
                    <li>Upload the exported <code>.txt</code> here. When it shows <b>Expired</b>, repeat and use <b>Change file</b>.</li>
                </ol>
            )}
        </div>
    );
};
