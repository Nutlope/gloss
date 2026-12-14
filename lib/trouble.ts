/** What a reader is told when a request breaks on the way, in place of the browser's own error. */
export const LOST = "The connection dropped before Gloss finished. Try again.";

/** For a reply that is not the JSON Gloss sends: a timeout, or an error page on the way. */
export const badReply = (status: number) => (status === 504 || status === 408 ? "That took too long. Try again." : `Gloss couldn't finish that just now (${status}). Try again.`);
