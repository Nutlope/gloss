/**
 * Why a request needs the reader's own Together key: they used today's free
 * reading ("reader"), everyone's free reading is spent for today
 * ("everyone"), or this server has no shared key at all ("start"). The
 * server says which; older answers without a reason count as "reader".
 */
export type KeyWhy = "reader" | "everyone" | "start";

export function keyWhy(j: { code?: string; reason?: string } | null | undefined): KeyWhy | undefined {
  if (j?.code !== "need_key") return undefined;
  return j.reason === "everyone" || j.reason === "start" ? j.reason : "reader";
}
