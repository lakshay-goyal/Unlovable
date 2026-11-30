/**
 * Largest JSON body the API parses. The biggest legitimate body is a plan prompt (5000 chars,
 * at most ~20 KB of UTF-8) or a turn message (4000 chars); 100 KB leaves headroom without letting
 * a client make the server buffer megabytes before validation runs.
 */
export { JSON_BODY_LIMIT } from '@repo/utils/constants/services/backend';
