import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
    Send, Facebook, AlertCircle, Loader2, Minus, Plus, Sparkles, Lock, Save,
    RefreshCw, CheckCircle2, XCircle, Clock, ExternalLink, Youtube, Eye, Flame, ShieldCheck, Pencil, Trash2,
} from 'lucide-react';
import { useConfirm } from '../../../components/ui/ConfirmDialog';
import {
    auto_post_service, AutoPostConfig, AutoPostFrequency, AutoPostState, AutoPostPlatform, AutoPostPreview,
    TopicsResult, CustomTopicInput,
} from '../../../services/auto_post_service';
import { CustomTopicForm } from './CustomTopicForm';
import { usePlatformAccess } from '../../../lib/platform_access';
import { YtCookiesCard } from './YtCookiesCard';
import { CommonSearchSelect, SearchSelectOption } from '../../../components/ui/CommonSearchSelect';
import { ThemedTimePicker } from '../../../components/ui/ThemedTimePicker';
import { WEEKDAY_OPTIONS } from '../schedules/scheduleMeta';

const MAX_POSTS_PER_DAY = 10;

const FREQUENCY_OPTIONS: SearchSelectOption[] = [
    { label: 'Every Day', value: 'every_day' },
    { label: 'Every Week', value: 'every_week' },
    { label: 'Every Month', value: 'every_month' },
];

type Draft = Pick<AutoPostConfig, 'social_account_id' | 'topics' | 'creative_commons_only' | 'frequency' | 'post_times' | 'weekdays' | 'month_days'>;

const PLATFORM_META: Record<AutoPostPlatform, {
    label: string; account: string; icon: React.ElementType; color: string; bg: string; subtitle: string;
}> = {
    facebook: {
        label: 'Facebook', account: 'Facebook Page', icon: Facebook, color: 'text-blue-400', bg: 'bg-blue-500/10',
        subtitle: 'AI writes a thought with emojis & hashtags and posts it to your Facebook Page on schedule — text only, no media.',
    },
    youtube: {
        label: 'YouTube', account: 'YouTube channel', icon: Youtube, color: 'text-red-400', bg: 'bg-red-500/10',
        subtitle: 'Pick one or more topics — at each slot we find a trending video in the next topic, AI writes the title & description (with credit to the creator) and uploads it to your channel. A video is never posted twice.',
    },
};

function compact(n: number): string {
    try { return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n); } catch { return String(n); }
}

function duration_label(sec: number): string {
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function ordinal(n: number): string {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Spread N default times between 09:00 and 21:00. */
function default_time(idx: number, count: number): string {
    const start = 9 * 60, end = 21 * 60;
    const mins = count <= 1 ? 10 * 60 : Math.round(start + ((end - start) / (count - 1)) * idx);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

function draft_from(c: AutoPostConfig): Draft {
    return {
        social_account_id: c.social_account_id,
        topics: c.topics ?? (c.topic ? [c.topic] : []),
        creative_commons_only: c.creative_commons_only !== false,
        frequency: c.frequency,
        post_times: c.post_times.length ? c.post_times : ['10:00'],
        weekdays: c.weekdays,
        month_days: c.month_days,
    };
}

const browser_tz = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
})();

const Switch: React.FC<{ checked: boolean; disabled?: boolean; busy?: boolean; onChange: (v: boolean) => void; title?: string }> = ({
    checked, disabled, busy, onChange, title,
}) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled || busy}
        title={title}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
            checked ? 'bg-emerald-500' : 'bg-text-muted/30'
        } ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
    >
        <span
            className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow transition-transform ${
                checked ? 'translate-x-6' : 'translate-x-1'
            }`}
        >
            {busy && <Loader2 size={12} className="animate-spin text-text-muted" />}
        </span>
    </button>
);

export default function AutoPostPage() {
    const navigate = useNavigate();
    const access = usePlatformAccess();
    const confirm = useConfirm();
    const [search_params, set_search_params] = useSearchParams();
    const available: AutoPostPlatform[] = (['facebook', 'youtube'] as AutoPostPlatform[]).filter(p => access.is_allowed(p));
    const requested = search_params.get('platform') as AutoPostPlatform | null;
    const platform: AutoPostPlatform = requested && available.includes(requested) ? requested : (available[0] ?? 'facebook');
    const meta = PLATFORM_META[platform];
    const is_yt = platform === 'youtube';
    const [loading, set_loading] = useState(true);
    const [state, set_state] = useState<AutoPostState | null>(null);
    const [draft, set_draft] = useState<Draft | null>(null);
    const [saving, set_saving] = useState(false);
    const [toggling, set_toggling] = useState(false);
    const [previewing, set_previewing] = useState(false);
    const [posting, set_posting] = useState(false);
    const [preview, set_preview] = useState<AutoPostPreview | null>(null);
    /** null = closed, 'new' = add form, else id of the custom topic being edited. */
    const [topic_form, set_topic_form] = useState<null | 'new' | string>(null);

    const load = useCallback(async (silent = false) => {
        if (!silent) set_loading(true);
        try {
            const res = await auto_post_service.get(platform);
            if (res.success && res.data) {
                set_state(res.data);
                set_draft(draft_from(res.data.config));
            }
        } catch (e: any) {
            toast.error(e?.message ?? 'Failed to load Auto Post settings');
        } finally {
            if (!silent) set_loading(false);
        }
    }, [platform]);

    useEffect(() => {
        set_state(null);
        set_draft(null);
        set_preview(null);
        set_topic_form(null);
        void load();
    }, [load]);

    const config = state?.config ?? null;
    const connected = !!state?.connected;

    const dirty = useMemo(() => {
        if (!config || !draft) return false;
        return JSON.stringify(draft_from(config)) !== JSON.stringify(draft)
            || config.timezone !== browser_tz;
    }, [config, draft]);

    const validation_error = useMemo(() => {
        if (!draft) return null;
        if (draft.frequency === 'every_week' && draft.weekdays.length === 0) return 'Pick at least one weekday';
        if (draft.frequency === 'every_month' && draft.month_days.length === 0) return 'Pick at least one day of month';
        if (new Set(draft.post_times).size !== draft.post_times.length) return 'Post times must be different';
        if (is_yt && draft.topics.length === 0) return 'Pick at least one topic';
        return null;
    }, [draft, is_yt]);

    const account_options: SearchSelectOption[] = useMemo(
        () => (state?.accounts ?? []).map(a => ({ label: a.name ?? PLATFORM_META[platform].account, value: a.id })),
        [state?.accounts, platform],
    );

    const topic_label = useCallback((id: string | null) => {
        const t = state?.topics.find(x => x.id === id);
        if (t) return `${t.emoji} ${t.label}`;
        return id?.startsWith('custom_') ? '🏷️ Deleted topic' : (id ?? '');
    }, [state?.topics]);

    const set_count = (n: number) => {
        const count = Math.max(1, Math.min(MAX_POSTS_PER_DAY, n));
        set_draft(d => d && ({
            ...d,
            post_times: Array.from({ length: count }, (_, i) => d.post_times[i] ?? default_time(i, count)),
        }));
    };
    const set_time = (idx: number, v: string) =>
        set_draft(d => d && ({ ...d, post_times: d.post_times.map((t, i) => (i === idx ? v : t)) }));
    const toggle_weekday = (wd: number) =>
        set_draft(d => d && ({
            ...d,
            weekdays: d.weekdays.includes(wd) ? d.weekdays.filter(x => x !== wd) : [...d.weekdays, wd].sort((a, b) => a - b),
        }));
    const toggle_month_day = (md: number) =>
        set_draft(d => d && ({
            ...d,
            month_days: d.month_days.includes(md) ? d.month_days.filter(x => x !== md) : [...d.month_days, md].sort((a, b) => a - b),
        }));

    async function save_settings(extra: { enabled?: boolean } = {}) {
        if (!draft) return false;
        if (validation_error && (extra.enabled ?? config?.enabled)) {
            toast.error(validation_error);
            return false;
        }
        const res = await auto_post_service.save(platform, { ...draft, timezone: browser_tz, ...extra });
        if (res.success && res.data) {
            set_state(s => s && ({ ...s, config: res.data! }));
            set_draft(draft_from(res.data));
            return true;
        }
        toast.error(res.message || 'Failed to save');
        return false;
    }

    async function on_save() {
        set_saving(true);
        try {
            if (await save_settings()) toast.success('Auto Post settings saved');
        } catch (e: any) {
            toast.error(e?.message ?? 'Failed to save');
        } finally {
            set_saving(false);
        }
    }

    async function on_toggle(next: boolean) {
        if (next && !connected) {
            toast.error(`Connect a ${meta.account} first`);
            return;
        }
        set_toggling(true);
        try {
            // Saves the current schedule together with the switch so what
            // the user sees is exactly what the cron runs.
            if (await save_settings({ enabled: next })) {
                toast.success(next ? 'Auto Post is ON' : 'Auto Post is OFF');
            }
        } catch (e: any) {
            toast.error(e?.message ?? 'Failed to update');
        } finally {
            set_toggling(false);
        }
    }

    /** Apply a topics API result without wiping the user's other unsaved edits. */
    function apply_topics_result(data: TopicsResult, select_id?: string, deselect_id?: string) {
        set_state(s => s && ({ ...s, topics: data.topics, config: data.config }));
        set_draft(d => d && ({
            ...d,
            topics: [
                ...d.topics.filter(t => t !== deselect_id),
                ...(select_id && !d.topics.includes(select_id) ? [select_id] : []),
            ],
        }));
        set_preview(null);
    }

    async function on_topic_submit(input: CustomTopicInput): Promise<boolean> {
        try {
            const editing_id = topic_form && topic_form !== 'new' ? topic_form : null;
            const res = editing_id
                ? await auto_post_service.update_topic(editing_id, input)
                : await auto_post_service.add_topic(input);
            if (res.success && res.data) {
                apply_topics_result(res.data, editing_id ? undefined : res.data.topic?.id);
                toast.success(res.message || (editing_id ? 'Topic updated' : 'Topic added'));
                set_topic_form(null);
                return true;
            }
            toast.error(res.message || 'Failed to save topic');
        } catch (e: any) {
            toast.error(e?.message ?? 'Failed to save topic');
        }
        return false;
    }

    async function on_topic_delete(id: string, label: string) {
        const ok = await confirm({
            title: `Delete "${label}"?`,
            message: 'The topic is removed from your list and from the selected topics. Past posts are not affected.',
            confirm_label: 'Delete',
            danger: true,
        });
        if (!ok) return;
        try {
            const res = await auto_post_service.delete_topic(id);
            if (res.success && res.data) {
                apply_topics_result(res.data, undefined, id);
                if (topic_form === id) set_topic_form(null);
                toast.success(res.message || 'Topic deleted');
            }
        } catch (e: any) {
            toast.error(e?.message ?? 'Delete failed');
        }
    }

    async function on_cc_toggle(next: boolean) {
        if (!next) {
            const ok = await confirm({
                title: 'Allow non-Creative-Commons videos?',
                message: 'Videos without a CC BY licence belong to their creators. Re-uploading them can trigger Content-ID claims, copyright strikes and channel termination. Credit is still added to the description, but that does not make it licensed.',
                confirm_label: 'Allow any licence',
                tone: 'warning',
            });
            if (!ok) return;
        }
        set_draft(d => d && ({ ...d, creative_commons_only: next }));
        set_preview(null);
    }

    async function on_preview() {
        set_previewing(true);
        try {
            const res = await auto_post_service.preview(platform, is_yt && draft
                ? { topics: draft.topics, creative_commons_only: draft.creative_commons_only }
                : {});
            if (res.success && res.data) set_preview(res.data);
            else toast.error(res.message || 'Preview failed');
        } catch (e: any) {
            toast.error(e?.message ?? 'AI generation failed');
        } finally {
            set_previewing(false);
        }
    }

    async function on_post_now() {
        set_posting(true);
        try {
            const res = await auto_post_service.post_now(platform);
            if (res.success) toast.success(res.message || `Posted to ${meta.label}`);
            else toast.error(res.message || 'Post failed');
        } catch (e: any) {
            toast.error(e?.message ?? 'Post failed');
        } finally {
            set_posting(false);
            void load(true);
        }
    }

    if (loading || !state || !draft || !config) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 size={28} className="animate-spin text-text-muted" />
            </div>
        );
    }

    const PlatformIcon = meta.icon;
    const per_label = draft.frequency === 'every_week' ? 'selected weekday' : draft.frequency === 'every_month' ? 'selected day' : 'day';

    return (
        <div className="p-4 sm:p-8 space-y-6 max-w-4xl">
            {/* Header */}
            <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
                    <Send size={20} className="text-blue-400" />
                </div>
                <div>
                    <h1 className="text-xl font-bold text-text-main">Auto Post</h1>
                    <p className="text-sm text-text-muted">{meta.subtitle}</p>
                </div>
            </div>

            {available.length > 1 && (
                <div className="inline-flex rounded-xl border border-border-subtle bg-bg-surface p-1 gap-1">
                    {available.map(p => {
                        const m = PLATFORM_META[p];
                        const Icon = m.icon;
                        const active = p === platform;
                        return (
                            <button key={p} type="button"
                                onClick={() => set_search_params(prev => { const n = new URLSearchParams(prev); n.set('platform', p); return n; }, { replace: true })}
                                className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${active
                                    ? `${m.bg} ${m.color}`
                                    : 'text-text-muted hover:text-text-main'}`}>
                                <Icon size={16} /> {m.label}
                            </button>
                        );
                    })}
                </div>
            )}

            {!connected && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                    <AlertCircle size={28} className="text-amber-400 shrink-0" />
                    <div className="flex-1">
                        <p className="font-semibold text-text-main">{meta.label} is not connected</p>
                        <p className="text-sm text-text-muted">Connect a {meta.account} to turn on Auto Post.</p>
                    </div>
                    <button
                        onClick={() => navigate('/dashboard/social-accounts')}
                        className="px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-medium transition-colors"
                    >
                        Connect {meta.label}
                    </button>
                </div>
            )}

            {/* On / Off */}
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-5 flex items-center gap-4">
                <div className={`w-10 h-10 rounded-xl ${meta.bg} flex items-center justify-center shrink-0`}>
                    <PlatformIcon size={20} className={meta.color} />
                </div>
                <div className="flex-1 min-w-0">
                    <p className="font-semibold text-text-main">{meta.label} Auto Post</p>
                    <p className="text-xs text-text-muted">
                        {config.enabled
                            ? `ON · ${draft.post_times.length} post(s) per ${per_label}${is_yt && config.topics.length ? ` · ${config.topics.length === 1 ? topic_label(config.topics[0]!) : `${config.topics.length} topics`} · ${config.creative_commons_only ? 'CC only' : 'any licence'}` : ''} · ${config.timezone}`
                            : connected ? 'OFF — set your schedule below, then switch on' : `Disabled until ${meta.label} is connected`}
                    </p>
                </div>
                <Switch
                    checked={config.enabled}
                    disabled={!connected && !config.enabled}
                    busy={toggling}
                    onChange={on_toggle}
                    title={!connected ? `Connect ${meta.label} first` : undefined}
                />
            </div>

            {is_yt && (
                <YtCookiesCard
                    cookies={config.cookies}
                    on_change={(next) => set_state(s => s && ({ ...s, config: { ...s.config, cookies: next } }))}
                />
            )}

            {/* Settings */}
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-5 space-y-5">
                {is_yt && (
                    <section className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">
                                Topics · {draft.topics.length} selected
                            </label>
                            <div className="flex gap-3 text-[11px]">
                                <button type="button" className="text-blue-400 hover:underline"
                                    onClick={() => { set_draft(d => d && ({ ...d, topics: state.topics.map(t => t.id) })); set_preview(null); }}>
                                    Select all
                                </button>
                                <button type="button" className="text-text-muted hover:text-text-main"
                                    onClick={() => { set_draft(d => d && ({ ...d, topics: [] })); set_preview(null); }}>
                                    Clear
                                </button>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {state.topics.map(t => {
                                const sel = draft.topics.includes(t.id);
                                return (
                                    <div key={t.id} className="relative group">
                                        <button type="button" aria-pressed={sel}
                                            title={t.custom ? `Searches: "${t.query}"` : undefined}
                                            onClick={() => {
                                                set_draft(d => d && ({
                                                    ...d,
                                                    topics: d.topics.includes(t.id) ? d.topics.filter(x => x !== t.id) : [...d.topics, t.id],
                                                }));
                                                set_preview(null);
                                            }}
                                            className={`w-full h-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-left border transition-colors ${t.custom ? 'pr-14' : ''} ${sel
                                                ? 'border-red-500/60 bg-red-500/10 text-text-main'
                                                : 'border-border-subtle text-text-muted hover:text-text-main'}`}>
                                            <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${sel ? 'bg-red-500 border-red-500' : 'border-text-muted/40'}`}>
                                                {sel && <CheckCircle2 size={12} className="text-white" />}
                                            </span>
                                            <span className="text-lg leading-none">{t.emoji}</span>
                                            <span className="font-medium min-w-0 truncate">{t.label}</span>
                                        </button>
                                        {t.custom && (
                                            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex gap-0.5">
                                                <button type="button" title="Edit topic"
                                                    onClick={() => set_topic_form(t.id)}
                                                    className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-text-muted/10">
                                                    <Pencil size={12} />
                                                </button>
                                                <button type="button" title="Delete topic"
                                                    onClick={() => void on_topic_delete(t.id, t.label)}
                                                    className="p-1.5 rounded-lg text-text-muted hover:text-red-400 hover:bg-red-500/10">
                                                    <Trash2 size={12} />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                            {topic_form === null && (
                                <button type="button" onClick={() => set_topic_form('new')}
                                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm border border-dashed border-border-subtle text-text-muted hover:text-text-main hover:border-red-500/50">
                                    <Plus size={14} /> Add your own topic
                                </button>
                            )}
                        </div>
                        {topic_form !== null && (
                            <CustomTopicForm
                                key={topic_form}
                                categories={state.categories ?? []}
                                initial={topic_form === 'new' ? null : state.topics.find(t => t.id === topic_form) ?? null}
                                on_submit={on_topic_submit}
                                on_cancel={() => set_topic_form(null)}
                            />
                        )}
                        <p className="text-[11px] text-text-muted">
                            Each slot uses the next selected topic in turn (skipping one that has nothing new). Videos under 4 minutes, ranked by views per hour. A source video is never posted twice.
                        </p>
                    </section>
                )}

                {is_yt && (
                    <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${draft.creative_commons_only ? 'border-border-subtle' : 'border-amber-500/40 bg-amber-500/5'}`}>
                        <ShieldCheck size={18} className={draft.creative_commons_only ? 'text-emerald-400 shrink-0' : 'text-amber-400 shrink-0'} />
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-text-main">Creative Commons only</p>
                            <p className="text-xs text-text-muted">
                                {draft.creative_commons_only
                                    ? 'ON — only videos licensed CC BY (free to reuse with credit) are posted.'
                                    : 'OFF — any video can be posted. Re-uploading copyrighted videos can get Content-ID claims, copyright strikes or channel termination.'}
                            </p>
                        </div>
                        <Switch
                            checked={draft.creative_commons_only}
                            onChange={(v) => { void on_cc_toggle(v); }}
                            title="Creative Commons only"
                        />
                    </div>
                )}

                <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {account_options.length > 1 && (
                        <div className="space-y-2 md:col-span-2">
                            <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">{meta.account}</label>
                            <CommonSearchSelect
                                options={account_options}
                                value={draft.social_account_id ?? account_options[0]?.value ?? null}
                                on_change={(v) => set_draft(d => d && ({ ...d, social_account_id: v }))}
                            />
                        </div>
                    )}
                    <div className="space-y-2">
                        <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">Period</label>
                        <CommonSearchSelect
                            options={FREQUENCY_OPTIONS}
                            value={draft.frequency}
                            on_change={(v) => set_draft(d => d && ({ ...d, frequency: (v || 'every_day') as AutoPostFrequency }))}
                        />
                    </div>
                    <div className="space-y-2">
                        <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">Posts count / {per_label}</label>
                        <div className="flex items-center gap-2">
                            <button type="button" onClick={() => set_count(draft.post_times.length - 1)}
                                className="p-2 rounded-xl border border-border-subtle text-text-muted hover:text-text-main">
                                <Minus size={14} />
                            </button>
                            <input
                                type="number"
                                min={1}
                                max={MAX_POSTS_PER_DAY}
                                value={draft.post_times.length}
                                onChange={(e) => set_count(parseInt(e.target.value || '1', 10))}
                                className="input-field text-center flex-1 min-w-0"
                            />
                            <button type="button" onClick={() => set_count(draft.post_times.length + 1)}
                                className="p-2 rounded-xl border border-border-subtle text-text-muted hover:text-text-main">
                                <Plus size={14} />
                            </button>
                        </div>
                    </div>
                </section>

                <section className="space-y-2">
                    <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">
                        Post times · {draft.post_times.length} per {per_label}
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {draft.post_times.map((t, i) => (
                            <div key={i} className="space-y-2">
                                <p className="text-[11px] text-text-muted">{ordinal(i + 1)} post time</p>
                                <ThemedTimePicker value={t} onChange={(v) => set_time(i, v)} />
                            </div>
                        ))}
                    </div>
                    <p className="text-[11px] text-text-muted">Times are in your timezone ({browser_tz}).</p>
                </section>

                {draft.frequency === 'every_week' && (
                    <section className="space-y-2">
                        <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">Weekdays</label>
                        <div className="flex flex-wrap gap-2">
                            {WEEKDAY_OPTIONS.map(wd => {
                                const sel = draft.weekdays.includes(wd.value);
                                return (
                                    <button key={wd.value} type="button" onClick={() => toggle_weekday(wd.value)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${sel
                                            ? 'border-brand-blue/60 bg-brand-blue/10 text-brand-blue'
                                            : 'border-border-subtle text-text-muted hover:text-text-main'}`}>
                                        {wd.short}
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                )}

                {draft.frequency === 'every_month' && (
                    <section className="space-y-2">
                        <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">Days of month</label>
                        <div className="grid grid-cols-7 sm:grid-cols-10 gap-1">
                            {Array.from({ length: 31 }, (_, i) => i + 1).map(d => {
                                const sel = draft.month_days.includes(d);
                                return (
                                    <button key={d} type="button" onClick={() => toggle_month_day(d)}
                                        className={`py-1.5 rounded-lg text-[11px] font-bold border ${sel
                                            ? 'border-brand-blue/60 bg-brand-blue/10 text-brand-blue'
                                            : 'border-border-subtle text-text-muted hover:text-text-main'}`}>
                                        {d}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-[11px] text-text-muted">Days a month doesn't have (e.g. 31) post on its last day.</p>
                    </section>
                )}

                {/* Auto generate — always on, read-only */}
                <div className="flex items-center gap-3 rounded-xl border border-border-subtle px-4 py-3">
                    <Sparkles size={18} className="text-purple-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-text-main flex items-center gap-1.5">
                            Auto generate content <Lock size={12} className="text-text-muted" />
                        </p>
                        <p className="text-xs text-text-muted">
                            {is_yt
                                ? 'AI writes every title, description & tags (with credit to the creator). Always on.'
                                : 'AI writes every post (thought + emojis + hashtags). Always on.'}
                        </p>
                    </div>
                    <Switch checked disabled onChange={() => { /* read-only */ }} title="Always on" />
                </div>

                {validation_error && <p className="text-xs text-amber-400">{validation_error}</p>}

                <div className="flex justify-end">
                    <button
                        onClick={on_save}
                        disabled={!dirty || saving}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
                    >
                        {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                        Save settings
                    </button>
                </div>
            </div>

            {/* Preview / Post now */}
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                    <p className="font-semibold text-text-main">Try it</p>
                    <div className="flex gap-2">
                        <button onClick={on_preview} disabled={previewing}
                            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border-subtle text-sm text-text-main hover:bg-text-muted/10 disabled:opacity-50">
                            {previewing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                            {is_yt ? 'Find video' : 'Generate preview'}
                        </button>
                        <button onClick={on_post_now} disabled={posting || !connected || (is_yt && !config.topics.length)}
                            title={!connected ? `Connect ${meta.label} first`
                                : is_yt && !config.topics.length ? 'Save at least one topic first'
                                : is_yt ? 'Find, download and upload a video now (may take a few minutes)'
                                : 'Generate a new post and publish now'}
                            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-blue-500 hover:bg-blue-600 text-white text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed">
                            {posting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                            Post now
                        </button>
                    </div>
                </div>
                {posting && is_yt && (
                    <p className="text-xs text-amber-400">Finding, downloading and uploading the video — this can take a few minutes.</p>
                )}
                {preview?.video ? (
                    <div className="space-y-3">
                        <a href={preview.video.url} target="_blank" rel="noreferrer"
                            className="flex flex-col sm:flex-row gap-3 rounded-xl border border-border-subtle p-3 hover:bg-text-muted/5">
                            {preview.video.thumbnail_url && (
                                <img src={preview.video.thumbnail_url} alt="" className="w-full sm:w-48 aspect-video object-cover rounded-lg shrink-0" />
                            )}
                            <div className="min-w-0 space-y-1">
                                <p className="text-[11px] uppercase font-bold text-text-muted tracking-wider">
                                    Source video ({preview.video.license === 'creativeCommon' ? 'CC BY' : 'standard licence'})
                                </p>
                                <p className="text-sm font-medium text-text-main line-clamp-2">{preview.video.title}</p>
                                <p className="text-xs text-text-muted">{preview.video.channel_title}</p>
                                <p className="flex flex-wrap items-center gap-3 text-xs text-text-muted">
                                    <span className="flex items-center gap-1"><Eye size={12} /> {compact(preview.video.view_count)}</span>
                                    <span className="flex items-center gap-1 text-orange-400"><Flame size={12} /> {compact(preview.video.views_per_hour)}/hr</span>
                                    <span>{duration_label(preview.video.duration_sec)}</span>
                                    <span>{new Date(preview.video.published_at).toLocaleDateString()}</span>
                                </p>
                            </div>
                        </a>
                        <div className="rounded-xl border border-border-subtle p-4 space-y-2">
                            <p className="text-[11px] uppercase font-bold text-text-muted tracking-wider">Will be uploaded as</p>
                            <p className="text-sm font-semibold text-text-main">{preview.title}</p>
                            <pre className="whitespace-pre-wrap break-words font-sans text-sm text-text-main">{preview.description}</pre>
                            {!!preview.tags?.length && <p className="text-xs text-text-muted">Tags: {preview.tags.join(', ')}</p>}
                        </div>
                        <p className="text-[11px] text-text-muted">Scheduled posts re-check trends at run time, so they may pick a different video.</p>
                    </div>
                ) : preview ? (
                    <pre className="whitespace-pre-wrap break-words font-sans text-sm text-text-main rounded-xl border border-border-subtle p-4">{preview.message}</pre>
                ) : (
                    <p className="text-sm text-text-muted">
                        {is_yt
                            ? 'Find the video the next post would pick (next topic in turn). Nothing is uploaded.'
                            : 'Generate a preview to see what an auto post looks like. Preview is not posted.'}
                    </p>
                )}
            </div>

            {/* History */}
            <div className="rounded-xl border border-border-subtle bg-bg-surface p-5 space-y-3">
                <div className="flex items-center justify-between">
                    <p className="font-semibold text-text-main">Recent posts</p>
                    <button onClick={() => void load(true)} className="text-text-muted hover:text-text-main" title="Refresh">
                        <RefreshCw size={14} />
                    </button>
                </div>
                {state.logs.length === 0 && <p className="text-sm text-text-muted">No auto posts yet.</p>}
                {state.logs.map(log => (
                    <div key={log.id} className="rounded-xl border border-border-subtle p-4 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            {log.status === 'posted' && <span className="flex items-center gap-1 text-emerald-400"><CheckCircle2 size={14} /> Posted</span>}
                            {log.status === 'failed' && <span className="flex items-center gap-1 text-red-400"><XCircle size={14} /> Failed</span>}
                            {log.status === 'pending' && <span className="flex items-center gap-1 text-amber-400"><Clock size={14} /> Posting…</span>}
                            {log.status === 'downloading' && <span className="flex items-center gap-1 text-amber-400"><Loader2 size={14} className="animate-spin" /> Downloading…</span>}
                            {log.status === 'publishing' && <span className="flex items-center gap-1 text-amber-400"><Loader2 size={14} className="animate-spin" /> Uploading to YouTube…</span>}
                            <span className="text-text-muted">
                                {log.slot_key.startsWith('manual:') ? 'Manual' : `Slot ${log.slot_key}`} · {new Date(log.posted_at ?? log.createdAt).toLocaleString()}
                            </span>
                            {log.post_url && (
                                <a href={log.post_url} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 text-blue-400 hover:underline">
                                    View <ExternalLink size={12} />
                                </a>
                            )}
                        </div>
                        {log.title && <p className="text-sm font-semibold text-text-main">{log.title}</p>}
                        {log.source_url && (
                            <p className="text-xs text-text-muted">
                                {log.topic && <span>{topic_label(log.topic)} · </span>}
                                Source:{' '}
                                <a href={log.source_url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">
                                    {log.source_title ?? log.source_video_id}
                                </a>
                                {log.source_channel && <span> by {log.source_channel}</span>}
                                {log.source_license && (
                                    <span className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold ${log.source_license === 'creativeCommon'
                                        ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'}`}>
                                        {log.source_license === 'creativeCommon' ? 'CC BY' : 'Standard licence'}
                                    </span>
                                )}
                            </p>
                        )}
                        {log.content && (is_yt ? (
                            <details>
                                <summary className="cursor-pointer text-xs text-text-muted">Description</summary>
                                <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm text-text-main">{log.content}</pre>
                            </details>
                        ) : (
                            <pre className="whitespace-pre-wrap break-words font-sans text-sm text-text-main">{log.content}</pre>
                        ))}
                        {log.error_message && <p className="text-xs text-red-400">{log.error_message}</p>}
                    </div>
                ))}
            </div>
        </div>
    );
}
