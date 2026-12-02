import React, { useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import { CommonSearchSelect } from '../../../components/ui/CommonSearchSelect';
import { AutoPostTopic, CustomTopicInput, YtCategory } from '../../../services/auto_post_service';

const EMOJI_CHOICES = ['🏷️', '🔥', '😂', '🎮', '⚽', '🎵', '🍔', '💄', '🐱', '🌌', '📚', '💡', '🎬', '✈️', '🚗', '💰'];

/** Inline add / edit form for a custom YouTube topic. */
export const CustomTopicForm: React.FC<{
    categories: YtCategory[];
    initial?: AutoPostTopic | null;
    on_submit: (input: CustomTopicInput) => Promise<boolean>;
    on_cancel: () => void;
}> = ({ categories, initial, on_submit, on_cancel }) => {
    const [label, set_label] = useState(initial?.label ?? '');
    const [query, set_query] = useState(initial?.query ?? '');
    const [emoji, set_emoji] = useState(initial?.emoji ?? '🏷️');
    const [category_id, set_category_id] = useState(initial?.category_id ?? '22');
    const [saving, set_saving] = useState(false);

    const name_ok = label.trim().length >= 2 && label.trim().length <= 40;
    const query_ok = !query.trim() || (query.trim().length >= 2 && query.trim().length <= 100);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!name_ok || !query_ok) return;
        set_saving(true);
        try {
            const ok = await on_submit({
                label: label.trim(),
                query: query.trim() || label.trim(),
                emoji,
                category_id,
            });
            if (ok && !initial) { set_label(''); set_query(''); }
        } finally {
            set_saving(false);
        }
    }

    return (
        <form onSubmit={submit} className="rounded-xl border border-red-500/30 bg-red-500/5 p-4 space-y-3">
            <p className="text-sm font-semibold text-text-main">{initial ? 'Edit topic' : 'Add your own topic'}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                    <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">Topic name</label>
                    <input
                        autoFocus
                        className="input-field w-full"
                        placeholder="e.g. Cricket Highlights"
                        maxLength={40}
                        value={label}
                        onChange={e => set_label(e.target.value)}
                    />
                </div>
                <div className="space-y-1">
                    <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">YouTube search phrase</label>
                    <input
                        className="input-field w-full"
                        placeholder={label.trim() || 'Same as the name'}
                        maxLength={100}
                        value={query}
                        onChange={e => set_query(e.target.value)}
                    />
                </div>
            </div>
            <p className="text-[11px] text-text-muted">
                The search phrase is what we type into YouTube search. Leave it empty to use the name. Short, specific phrases work best (e.g. "cricket catch", "street food india").
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                    <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">Icon</label>
                    <div className="flex flex-wrap gap-1">
                        {EMOJI_CHOICES.map(em => (
                            <button key={em} type="button" onClick={() => set_emoji(em)}
                                className={`w-8 h-8 rounded-lg text-lg border ${emoji === em ? 'border-red-500/60 bg-red-500/10' : 'border-border-subtle hover:bg-text-muted/10'}`}>
                                {em}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="space-y-1">
                    <label className="text-[11px] uppercase font-bold text-text-muted tracking-wider">YouTube category (for uploads)</label>
                    <CommonSearchSelect
                        options={categories.map(c => ({ label: c.label, value: c.id }))}
                        value={category_id}
                        on_change={(v) => set_category_id(v || '22')}
                    />
                </div>
            </div>

            <div className="flex justify-end gap-2">
                <button type="button" onClick={on_cancel}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border-subtle text-sm text-text-muted hover:text-text-main">
                    <X size={14} /> Cancel
                </button>
                <button type="submit" disabled={saving || !name_ok || !query_ok}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-medium disabled:opacity-40">
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {initial ? 'Save topic' : 'Add topic'}
                </button>
            </div>
        </form>
    );
};
