import { AccessError, requireUser } from "@/lib/auth/session";
import { exportLedger, header } from "@/lib/finance/csv";
import { getWalletOptions } from "@/lib/finance/wallets";
import { yearSchema } from "@/lib/finance/reports";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const params = new URL(request.url).searchParams;
    const year = params.get("year");
    if (year !== null && (params.getAll("year").length !== 1 || !yearSchema.safeParse(year).success)) {
      return new Response(null, { status: 400, headers: { "Cache-Control": "no-store" } });
    }
    const template = params.has("template");
    const csv = template ? "\uFEFF" + header + ((await getWalletOptions(user.id)).enabled ? ",wallet" : "") + "\r\n" : await exportLedger(user.id, year);
    return new Response(csv, { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="duitflow-${template ? "template" : year ?? "all"}.csv"`,
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof AccessError) return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
    throw error;
  }
}
