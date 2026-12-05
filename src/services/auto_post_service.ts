import { api_client, normalize_envelope, ServiceEnvelope } from "@/lib/api_client";

export type AutoPostFrequency = "every_day" | "every_week" | "every_month";
export type AutoPostPlatform = "facebook" | "youtube";

export interface AutoPostConfig {
    id: string;
    platform: AutoPostPlatform;
    enabled: boolean;
    social_account_id: string | null;
    /** YouTube only — topic id from `AutoPostState.topics`. */
    topic: string | null;
    /** YouTube only — selected topic ids; slots rotate through them. */
    topics: string[];
    /** YouTube only — true: Creative-Commons videos only; false: any licence. */
    creative_commons_only: boolean;
    frequency: AutoPostFrequency;
    /** HH:MM in `timezone`. Length = posts per day. */
    post_times: string[];
    weekdays: number[];
    month_days: number[];
    timezone: string;
    /** Always true — content is always AI-generated. */
    auto_generate: true;
    enabled_at: string | null;
    updatedAt: string;
    /** YouTube only — uploaded cookies.txt for the downloader's bot check. */
    cookies: YtCookiesInfo | null;
}

export type YtCookiesInfo =
    | { uploaded: false }
    | {
        uploaded: true;
        file_name: string;
        uploaded_at: string;
        cookie_count: number;
        login_cookies: string[];
        expires_at: string | null;
        status: "active" | "expired";
        expired_at: string | null;
        expired_reason: string | null;
    };

export interface AutoPostLog {
    id: string;
    platform: AutoPostPlatform;
    slot_key: string;
    /** YouTube only — uploaded video title. */
    title: string | null;
    /** FB: post text · YT: video description. */
    content: string | null;
    topic: string | null;
    source_video_id: string | null;
    source_title: string | null;
    source_channel: string | null;
    source_license: string | null;
    source_url: string | null;
    /** YT external-downloader flow — R2 key of the downloaded source. */
    r2_key: string | null;
    /** downloading/publishing — YouTube external-downloader flow. */
    status: "pending" | "downloading" | "publishing" | "posted" | "failed";
    platform_post_id: string | null;
    post_url: string | null;
    error_message: string | null;
    posted_at: string | null;
    createdAt: string;
}

export interface AutoPostAccount {
    id: string;
    page_id: string | null;
    page_name: string | null;
    channel_id: string | null;
    name: string | null;
}

export interface AutoPostTopic {
    id: string;
    label: string;
    emoji: string;
    /** true = user-defined (editable / deletable). */
    custom: boolean;
    /** Custom topics only. */
    query?: string;
    category_id?: string;
}

export interface YtCategory {
    id: string;
    label: string;
}

export interface CustomTopicInput {
    label: string;
    query?: string;
    emoji?: string;
    category_id?: string;
}

export interface TopicsResult {
    topics: AutoPostTopic[];
    config: AutoPostConfig;
    topic?: AutoPostTopic;
}

export interface AutoPostState {
    platform: AutoPostPlatform;
    config: AutoPostConfig;
    accounts: AutoPostAccount[];
    connected: boolean;
    topics: AutoPostTopic[];
    categories: YtCategory[];
    logs: AutoPostLog[];
}

export interface CcVideo {
    video_id: string;
    title: string;
    channel_title: string;
    published_at: string;
    duration_sec: number;
    view_count: number;
    views_per_hour: number;
    thumbnail_url: string | null;
    url: string;
    license: string;
}

export interface AutoPostPreview {
    message: string;
    topic: string;
    /** YouTube only. */
    title?: string;
    description?: string;
    tags?: string[];
    video?: CcVideo;
    alternatives?: CcVideo[];
}

export type SaveAutoPostPayload = Partial<
    Pick<AutoPostConfig, "enabled" | "social_account_id" | "topic" | "topics" | "creative_commons_only" | "frequency" | "post_times" | "weekdays" | "month_days" | "timezone">
>;

/**
 * Fill fields an older backend may not send yet, so a frontend deployed
 * ahead of the backend never crashes (e.g. `config.topics.length` on
 * undefined blanked the whole page).
 */
export function normalize_config(raw: any): AutoPostConfig {
    const c = (raw ?? {}) as Partial<AutoPostConfig>;
    return {
        ...(c as AutoPostConfig),
        platform: (c.platform ?? "facebook") as AutoPostPlatform,
        enabled: !!c.enabled,
        social_account_id: c.social_account_id ?? null,
        topic: c.topic ?? null,
        topics: Array.isArray(c.topics) ? c.topics : c.topic ? [c.topic] : [],
        creative_commons_only: c.creative_commons_only !== false,
        frequency: (c.frequency ?? "every_day") as AutoPostFrequency,
        post_times: Array.isArray(c.post_times) ? c.post_times : ["10:00"],
        weekdays: Array.isArray(c.weekdays) ? c.weekdays : [],
        month_days: Array.isArray(c.month_days) ? c.month_days : [],
        timezone: c.timezone ?? "UTC",
        cookies: c.cookies ?? null,
    };
}

function normalize_state(raw: any, platform: AutoPostPlatform): AutoPostState {
    const s = (raw ?? {}) as Partial<AutoPostState>;
    return {
        ...(s as AutoPostState),
        platform: s.platform ?? platform,
        config: normalize_config(s.config),
        accounts: Array.isArray(s.accounts) ? s.accounts : [],
        connected: !!s.connected,
        topics: (Array.isArray(s.topics) ? s.topics : []).map(t => ({ ...t, custom: !!t.custom })),
        categories: Array.isArray(s.categories) ? s.categories : [],
        logs: Array.isArray(s.logs) ? s.logs : [],
    };
}

function normalize_topics_result(env: ServiceEnvelope<TopicsResult>): ServiceEnvelope<TopicsResult> {
    if (env.data) {
        env.data = {
            ...env.data,
            topics: (Array.isArray(env.data.topics) ? env.data.topics : []).map(t => ({ ...t, custom: !!t.custom })),
            config: normalize_config(env.data.config),
        };
    }
    return env;
}

export const auto_post_service = {
    async get(platform: AutoPostPlatform): Promise<ServiceEnvelope<AutoPostState>> {
        const res = await api_client.get("/api/auto-post", { params: { platform } });
        const env = normalize_envelope<AutoPostState>(res.data);
        if (env.data) env.data = normalize_state(env.data, platform);
        return env;
    },

    async save(platform: AutoPostPlatform, payload: SaveAutoPostPayload): Promise<ServiceEnvelope<AutoPostConfig>> {
        const res = await api_client.put("/api/auto-post", { ...payload, platform });
        const env = normalize_envelope<AutoPostConfig>(res.data);
        if (env.data) env.data = normalize_config(env.data);
        return env;
    },

    async preview(
        platform: AutoPostPlatform,
        opts: { topics?: string[]; creative_commons_only?: boolean } = {},
    ): Promise<ServiceEnvelope<AutoPostPreview>> {
        const res = await api_client.post("/api/auto-post/preview", { platform, ...opts });
        return normalize_envelope<AutoPostPreview>(res.data);
    },

    async add_topic(input: CustomTopicInput): Promise<ServiceEnvelope<TopicsResult>> {
        const res = await api_client.post("/api/auto-post/youtube/topics", input);
        return normalize_topics_result(normalize_envelope<TopicsResult>(res.data));
    },

    async update_topic(id: string, input: CustomTopicInput): Promise<ServiceEnvelope<TopicsResult>> {
        const res = await api_client.put(`/api/auto-post/youtube/topics/${encodeURIComponent(id)}`, input);
        return normalize_topics_result(normalize_envelope<TopicsResult>(res.data));
    },

    async delete_topic(id: string): Promise<ServiceEnvelope<TopicsResult>> {
        const res = await api_client.delete(`/api/auto-post/youtube/topics/${encodeURIComponent(id)}`);
        return normalize_topics_result(normalize_envelope<TopicsResult>(res.data));
    },

    async upload_cookies(file: File): Promise<ServiceEnvelope<YtCookiesInfo>> {
        const form = new FormData();
        form.append("file", file);
        const res = await api_client.post("/api/auto-post/youtube/cookies", form, {
            headers: { "Content-Type": "multipart/form-data" },
        });
        return normalize_envelope<YtCookiesInfo>(res.data);
    },

    async delete_cookies(): Promise<ServiceEnvelope<YtCookiesInfo>> {
        const res = await api_client.delete("/api/auto-post/youtube/cookies");
        return normalize_envelope<YtCookiesInfo>(res.data);
    },

    async post_now(platform: AutoPostPlatform): Promise<ServiceEnvelope<AutoPostLog>> {
        const res = await api_client.post("/api/auto-post/post-now", { platform });
        return normalize_envelope<AutoPostLog>(res.data);
    },
};
