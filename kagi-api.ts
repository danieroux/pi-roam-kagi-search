// The official Kagi Search and Extract API calls: the two tools' requests, error messages and the markdown their
// answers format to (a port of @mjakl/pi-kagi-api's kagi_search and kagi_extract). Server code only; it takes the
// key as an argument and never logs it. No imports: plain JavaScript + fetch, so a script can test it on its own.

const KAGI_API_BASE_URL = "https://kagi.com/api/v1";

/** A failure talking to Kagi, or arguments its API refuses; the message is safe to show (never holds the key). */
export class KagiApiError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "KagiApiError";
	}
}

interface KagiMeta {
	trace?: string;
	node?: string;
	ms?: number;
	[key: string]: unknown;
}

interface KagiSearchResult {
	url?: string;
	title?: string;
	snippet?: string;
	time?: string;
	image?: { url?: string; height?: number; width?: number };
	props?: Record<string, unknown>;
}

interface KagiSearchResponse {
	meta?: KagiMeta;
	data?: Record<string, unknown>;
}

interface DisplaySearchResult extends KagiSearchResult {
	category: string;
}

interface KagiExtractPage {
	url: string;
	markdown?: string | null;
}

interface KagiExtractError {
	code: string;
	url: string;
	message?: string | null;
	location?: string | null;
}

interface KagiExtractResponse {
	meta?: KagiMeta;
	data?: KagiExtractPage[];
	errors?: KagiExtractError[];
}

interface KagiApiErrorBody {
	meta?: KagiMeta;
	error?: unknown;
	errors?: unknown;
	message?: unknown;
	detail?: unknown;
}

export interface SearchResult {
	readonly text: string;
	readonly query: string;
	readonly resultCount: number;
	readonly relatedCount: number;
	readonly trace?: string;
	readonly ms?: number;
}

export interface ExtractResult {
	readonly text: string;
	readonly urls: string[];
	readonly pageCount: number;
	readonly errorCount: number;
	readonly trace?: string;
	readonly ms?: number;
}

const SEARCH_RESULT_SECTIONS = [
	"search",
	"code",
	"news",
	"interesting_news",
	"interesting_finds",
	"image",
	"video",
	"podcast",
	"podcast_creator",
	"infobox",
	"direct_answer",
	"weather",
	"listicle",
	"web_archive",
	"package_tracking",
	"public_records",
];

const RELATED_SEARCH_SECTIONS = ["related_search", "adjacent_question"];

/** Strips spaces and an optional `Bearer ` prefix from an API key as typed or pasted. */
export function normalizeApiKey(apiKey: string): string {
	const trimmed = apiKey.trim();
	return trimmed.toLowerCase().startsWith("bearer ") ? trimmed.slice(7).trim() : trimmed;
}

/** Whether `key` looks like a key to send: 10 to 1024 visible characters, no whitespace or control characters. */
export function isWellFormedApiKey(key: string): boolean {
	if (key.length < 10 || key.length > 1024 || /\s/.test(key)) return false;
	for (let at = 0; at < key.length; at++) {
		const code = key.charCodeAt(at);
		if (code < 0x20 || code === 0x7f) return false;
	}
	return true;
}

function clampInteger(value: unknown, defaultValue: number, min: number, max: number): number {
	if (typeof value !== "number" || !Number.isFinite(value)) return defaultValue;
	return Math.max(min, Math.min(max, Math.trunc(value)));
}

function clampNumber(value: unknown, min: number, max: number): number | undefined {
	if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
	return Math.max(min, Math.min(max, value));
}

function unknownToString(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function traceSuffix(meta?: KagiMeta): string {
	return meta?.trace ? ` (trace: ${meta.trace})` : "";
}

function extractErrorMessage(body: KagiApiErrorBody | undefined, fallback: string): string {
	if (!body) return fallback;
	const message = unknownToString(body.message) ?? unknownToString(body.detail);
	if (message) return message;
	if (typeof body.error === "string") return body.error;
	if (body.error && typeof body.error === "object") {
		const error = body.error as Record<string, unknown>;
		const errorMessage =
			unknownToString(error.message) ?? unknownToString(error.detail) ?? unknownToString(error.code);
		if (errorMessage) return errorMessage;
	}
	if (Array.isArray(body.errors) && body.errors.length > 0) {
		const first = body.errors[0] as Record<string, unknown> | string;
		if (typeof first === "string") return first;
		const errorMessage =
			unknownToString(first.message) ?? unknownToString(first.detail) ?? unknownToString(first.code);
		if (errorMessage) return errorMessage;
	}
	return fallback;
}

/** A signal that ends when the caller's does or after `ms`, whichever comes first. */
function deadline(ms: number, caller?: AbortSignal): AbortSignal {
	const timeout = AbortSignal.timeout(ms);
	return caller === undefined ? timeout : AbortSignal.any([caller, timeout]);
}

async function kagiPost<T>(
	endpoint: string,
	apiKey: string,
	body: Record<string, unknown>,
	timeoutMs: number,
	caller?: AbortSignal,
): Promise<T> {
	const signal = deadline(timeoutMs, caller);
	let response: Response;
	try {
		response = await fetch(`${KAGI_API_BASE_URL}${endpoint}`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
				Accept: "application/json",
				"User-Agent": "kagi-pi-roam/0.1",
			},
			body: JSON.stringify(body),
			signal,
		});
	} catch (error) {
		if (caller?.aborted === true) throw error;
		if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))
			throw new KagiApiError("The Kagi API request timed out");
		const message = error instanceof Error ? error.message : String(error);
		throw new KagiApiError(`Could not reach the Kagi API: ${message}`);
	}

	let raw: string;
	try {
		raw = await response.text();
	} catch (error) {
		if (caller?.aborted === true) throw error;
		if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))
			throw new KagiApiError("The Kagi API request timed out");
		throw new KagiApiError("The Kagi API response could not be read");
	}
	let parsed: unknown;
	if (raw) {
		try {
			parsed = JSON.parse(raw);
		} catch {
			parsed = undefined;
		}
	}

	if (!response.ok) {
		const errorBody =
			parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as KagiApiErrorBody) : undefined;
		const message = extractErrorMessage(errorBody, response.statusText || `HTTP ${response.status}`);
		const suffix = traceSuffix(errorBody?.meta);
		if (response.status === 401) throw new KagiApiError(`Invalid Kagi API key${suffix}`);
		if (response.status === 403) throw new KagiApiError(`Kagi API access forbidden: ${message}${suffix}`);
		if (response.status === 429) throw new KagiApiError(`Kagi API rate limit exceeded: ${message}${suffix}`);
		throw new KagiApiError(`Kagi API HTTP ${response.status}: ${message}${suffix}`);
	}

	return (parsed ?? {}) as T;
}

function resultArray(value: unknown): KagiSearchResult[] {
	return Array.isArray(value) ? (value as KagiSearchResult[]) : [];
}

function collectSearchResults(response: KagiSearchResponse, limit: number): DisplaySearchResult[] {
	const data = response.data ?? {};
	const results: DisplaySearchResult[] = [];
	const sectionNames = [
		...SEARCH_RESULT_SECTIONS,
		...Object.keys(data).filter(
			(section) => !SEARCH_RESULT_SECTIONS.includes(section) && !RELATED_SEARCH_SECTIONS.includes(section),
		),
	];
	for (const section of sectionNames) {
		if (results.length >= limit) break;
		for (const result of resultArray(data[section])) {
			if (results.length >= limit) break;
			if (!result || (!result.title && !result.url && !result.snippet)) continue;
			results.push({ ...result, category: section });
		}
	}
	return results;
}

function collectRelatedSearches(response: KagiSearchResponse): string[] {
	const data = response.data ?? {};
	const related: string[] = [];
	for (const section of RELATED_SEARCH_SECTIONS) {
		for (const result of resultArray(data[section])) {
			const question = unknownToString(result.props?.question);
			const value = question ?? unknownToString(result.title) ?? unknownToString(result.snippet);
			if (value && !related.includes(value)) related.push(value);
		}
	}
	return related;
}

function formatCategory(category: string): string {
	return category.replace(/_/g, " ");
}

function formatSearchResults(response: KagiSearchResponse, limit: number): string {
	const results = collectSearchResults(response, limit);
	const relatedSearches = collectRelatedSearches(response);
	let output = "";
	if (results.length > 0) {
		output += "## Search Results\n\n";
		for (let i = 0; i < results.length; i++) {
			const result = results[i];
			const title = result.title?.trim() || result.url?.trim() || "Untitled result";
			output += `### ${i + 1}. ${title}\n`;
			if (result.url) output += `**URL:** ${result.url}\n`;
			if (result.category !== "search") output += `**Type:** ${formatCategory(result.category)}\n`;
			if (result.time) output += `**Date:** ${result.time}\n`;
			if (result.image?.url) output += `**Image:** ${result.image.url}\n`;
			if (result.snippet) output += `${result.snippet.trim()}\n`;
			output += "\n";
		}
	} else {
		output += "No search results found.\n";
	}
	if (relatedSearches.length > 0) {
		output += "## Related Searches\n\n";
		output += relatedSearches.map((search) => `- ${search}`).join("\n");
		output += "\n";
	}
	return output.trim();
}

function normalizeExtractUrls(urls: readonly string[]): string[] {
	const normalized: string[] = [];
	const seen = new Set<string>();
	for (const rawUrl of urls) {
		const trimmed = rawUrl.trim();
		if (!trimmed) continue;
		let parsed: URL;
		try {
			parsed = new URL(trimmed);
		} catch {
			throw new KagiApiError(`Invalid URL: ${trimmed}`);
		}
		if (parsed.protocol !== "https:") throw new KagiApiError(`Kagi Extract API requires HTTPS URLs: ${trimmed}`);
		const url = parsed.toString();
		if (!seen.has(url)) {
			normalized.push(url);
			seen.add(url);
		}
	}
	if (normalized.length === 0) throw new KagiApiError("At least one HTTPS URL is required");
	if (normalized.length > 10) throw new KagiApiError("Kagi Extract API supports at most 10 URLs per request");
	return normalized;
}

function formatExtractResults(response: KagiExtractResponse): string {
	const pages = Array.isArray(response.data) ? response.data : [];
	const errors = Array.isArray(response.errors) ? response.errors : [];
	let output = "";
	if (pages.length > 0) {
		output += "## Extracted Pages\n\n";
		for (let i = 0; i < pages.length; i++) {
			const page = pages[i];
			output += `### ${i + 1}. ${page.url}\n\n`;
			if (page.markdown?.trim()) output += `${page.markdown.trim()}\n\n`;
			else output += "_No markdown content returned._\n\n";
		}
	}
	if (errors.length > 0) {
		output += "## Extraction Errors\n\n";
		for (const error of errors) {
			const location = error.location ? ` (${error.location})` : "";
			const message = error.message ? `: ${error.message}` : "";
			output += `- ${error.code}${location}${message}\n`;
		}
	}
	return output.trim() || "No extracted content returned.";
}

/**
 * Searches the web with the official Kagi Search API. `limit` is 1 to 50 (10 without); `caller` cancels the request.
 * Throws `KagiApiError` with a message safe to show.
 */
export async function kagiSearch(
	apiKey: string,
	query: string,
	limit: unknown,
	caller?: AbortSignal,
): Promise<SearchResult> {
	if (query.trim() === "") throw new KagiApiError("Query cannot be empty");
	const n = clampInteger(limit, 10, 1, 50);
	const response = await kagiPost<KagiSearchResponse>(
		"/search",
		apiKey,
		{ query, workflow: "search", limit: n },
		30_000,
		caller,
	);
	const results = collectSearchResults(response, n);
	const related = collectRelatedSearches(response);
	const trace = unknownToString(response.meta?.trace);
	const ms = typeof response.meta?.ms === "number" ? response.meta.ms : undefined;
	return {
		text: formatSearchResults(response, n),
		query,
		resultCount: results.length,
		relatedCount: related.length,
		...(trace === undefined ? {} : { trace }),
		...(ms === undefined ? {} : { ms }),
	};
}

/**
 * Extracts HTTPS pages as markdown with the official Kagi Extract API. `urls` holds 1 to 10 HTTPS URLs; `timeout` is
 * Kagi's own extraction wait in seconds, 0.5 to 10. Throws `KagiApiError` with a message safe to show.
 */
export async function kagiExtract(
	apiKey: string,
	urls: readonly string[],
	timeout: unknown,
	caller?: AbortSignal,
): Promise<ExtractResult> {
	const normalized = normalizeExtractUrls(urls);
	const wait = clampNumber(timeout, 0.5, 10);
	const body: Record<string, unknown> = { pages: normalized.map((url) => ({ url })) };
	if (wait !== undefined) body.timeout = wait;
	const response = await kagiPost<KagiExtractResponse>(
		"/extract",
		apiKey,
		body,
		Math.max(20_000, (wait ?? 0) * 1000 + 15_000),
		caller,
	);
	const pages = Array.isArray(response.data) ? response.data : [];
	const errors = Array.isArray(response.errors) ? response.errors : [];
	const trace = unknownToString(response.meta?.trace);
	const ms = typeof response.meta?.ms === "number" ? response.meta.ms : undefined;
	return {
		text: formatExtractResults(response),
		urls: normalized,
		pageCount: pages.length,
		errorCount: errors.length,
		...(trace === undefined ? {} : { trace }),
		...(ms === undefined ? {} : { ms }),
	};
}
