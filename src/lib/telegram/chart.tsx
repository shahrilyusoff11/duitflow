import "server-only";
import { botText } from "@/lib/i18n/bot";
import { ImageResponse } from "next/og";
import { Decimal, formatMyr } from "@/lib/finance/money";
import type { getTelegramReport } from "./dal";

type Report = Pick<Awaited<ReturnType<typeof getTelegramReport>>, "income" | "expense" | "net" | "breakdown">;
const ink = "#112f35", mint = "#62e3b1", coral = "#ff9d78";
const row = { display: "flex", justifyContent: "space-between", alignItems: "center" } as const;
const column = { display: "flex", flexDirection: "column" } as const;

// Only fixed local glyphs reach the renderer. In particular, no remote emoji lookup.
function label(name: string) {
  const text = name.replace(/[^\x20-\x7e]/g, " ").replace(/\s+/g, " ").trim();
  return text.length > 24 ? text.slice(0, 23) + "…" : text || botText("Kategori");
}

function bar(amount: string, scale: Decimal, color: string, background: string) {
  const width = scale.isZero() ? "0%" : new Decimal(amount).div(scale).times(100).clamp(0, 100).toFixed(2) + "%";
  return <div style={{ display: "flex", background, height: 20, borderRadius: 10, marginTop: 14 }}>
    <div style={{ width, background: color, borderRadius: 10 }} />
  </div>;
}

export async function renderChart(report: Report, month: string) {
  const scale = Decimal.max(report.income, report.expense);
  const total = new Decimal(report.expense);
  const top = report.breakdown.slice(0, 5);
  const height = 750 + Math.max(top.length, 1) * 115;
  const element = <div style={{ ...column, width: "100%", height: "100%", background: "#f2f6f3", fontSize: 34, color: ink }}>
    <div style={{ ...column, background: ink, color: "#ffffff", padding: "52px 62px 58px" }}>
      <div style={{ ...row, color: mint, fontSize: 30, letterSpacing: 3 }}>
        <span>DUITFLOW</span><span>{month}</span>
      </div>
      <div style={{ marginTop: 44, color: "#b3d2ce" }}>{botText("Jumlah bersih")}</div>
      <div style={{ fontSize: 62, marginTop: 4, color: new Decimal(report.net).lt(0) ? coral : "white" }}>{formatMyr(report.net).replace("−", "-")}</div>
      {([[botText("Pendapatan"), report.income, mint], [botText("Belanja"), report.expense, coral]] as const).map(([title, value, color]) =>
        <div key={title} style={{ ...column, marginTop: 32 }}>
          <div style={row}><span>{title}</span><span>{formatMyr(value)}</span></div>
          {bar(value, scale, color, "#345259")}
        </div>)}
    </div>
    <div style={{ ...column, padding: "42px 62px" }}>
      <div style={{ ...row, marginBottom: 32 }}><span style={{ fontSize: 40 }}>{botText("Belanja tertinggi")}</span><span style={{ fontSize: 26, color: "#46726e" }}>{botText("Bahagian jumlah belanja")}</span></div>
      {top.length === 0 && <div style={{ height: 115 }}>{botText("Tiada belanja direkod.")}</div>}
      {top.map((item, index) =>
        <div key={index} style={{ ...column, height: 115 }}>
          <div style={row}>
            <span style={{ maxWidth: 485, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{label(item.categoryName)}</span>
            <span>{formatMyr(item.amount)} · {new Decimal(item.amount).times(100).div(total).toFixed(1)}%</span>
          </div>
          {bar(item.amount, total, "#13866e", "#d9e6e1")}
        </div>)}
      <div style={{ fontSize: 26, color: "#46726e" }}>{botText("Rekod DuitFlow sahaja   /   Laporan penuh di /report {0}", month)}</div>
    </div>
  </div>;
  const response = new ImageResponse(element, { width: 1080, height, headers: { "Cache-Control": "private, no-store" } });
  return Buffer.from(await response.arrayBuffer());
}
