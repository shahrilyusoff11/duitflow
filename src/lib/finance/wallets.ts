import "server-only";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { sensitiveInput } from "@/lib/telegram/text";
import { parseDate, todayInMalaysia } from "./dates";
import { authorize } from "./dal";
import { billVersionSchema, idSchema } from "./validation";
import { lockWalletOwner, movementSchema, postMovement, prepareMovement, walletBook, WalletError, zeroOrMoney } from "./wallet-core";

export async function getWalletOptions(userId: string) {
  await authorize(userId);
  const book = await getDatabase().$transaction(tx=>walletBook(tx,userId),{isolationLevel:"RepeatableRead"});
  return {enabled:book.enabled,version:book.version,choices:book.rows.map(({id,name,isDefault,balance,snapshotOn,savingsOnly,opening})=>
    ({id,name,isDefault,balance,snapshotOn,savingsOnly,opening}))};
}

export async function getWalletBook(userId: string) {
  await authorize(userId);
  return getDatabase().$transaction(tx => walletBook(tx, userId), { isolationLevel: "RepeatableRead" });
}

export async function getWalletPage(userId: string, page: number) {
  await authorize(userId);
  z.number().int().min(1).max(10000).parse(page);
  return getDatabase().$transaction(async tx => {
    const book = await walletBook(tx, userId);
    const history = book.enabled ? await tx.walletMovement.findMany({ where: { userId }, include:{saving:{select:{id:true}}},
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 12, take: 13 }) : [];
    return { ...book, more: history.length > 12, history: history.slice(0, 12).map(m => ({
      id: m.id, saving:!!m.saving, from: book.rows.find(a => a.id === m.fromId)?.name, to: book.rows.find(a => a.id === m.toId)?.name,
      amount: m.amount.toFixed(2), note: m.note, date: m.occurredOn.toISOString().slice(0, 10),
    })) };
  }, { isolationLevel: "RepeatableRead" });
}

const nameSchema = z.string().trim().min(1).max(40).regex(/^[\p{L}\p{N}][\p{L}\p{N} ._&'’-]*$/u)
  .transform(name => name.replace(/\s+/g, " ")).refine(name => !sensitiveInput.test(name.replace(/\bbank\b/gi, "")) && !/\d{6}/.test(name));
const kindSchema = z.enum(["BANK", "CASH", "EWALLET", "OTHER"]);

export async function changeWallet(userId: string, form: FormData) {
  await authorize(userId, true);
  const version = billVersionSchema.parse(form.get("version"));
  const operation = z.enum(["toggle", "create", "edit", "default", "remove", "transfer", "adjust", "confirm", "reverse"]).parse(form.get("operation"));
  return getDatabase().$transaction(async tx => {
    const owner = await lockWalletOwner(tx, userId);
    if (owner.walletVersion !== version || (operation !== "toggle" && !owner.walletsEnabled)) throw new WalletError();
    if (operation === "transfer" || operation === "adjust") {
      const book = await walletBook(tx, userId);
      return prepareMovement(book, idSchema.parse(form.get("id")),
        operation === "transfer" ? idSchema.parse(form.get("destination")) : null,
        z.string().parse(form.get("amount")), z.string().trim().max(120).parse(form.get("note") ?? ""));
    }
    if (operation === "confirm") {
      const movement = movementSchema.parse(JSON.parse(z.string().max(3000).parse(form.get("review"))));
      if (!await postMovement(tx, userId, movement)) throw new WalletError();
      return;
    }
    if (operation === "reverse") {
      const id = z.uuid().parse(form.get("id"));
      if (!(await tx.walletMovement.deleteMany({ where: { id, userId, saving:null } })).count) throw new WalletError();
      return;
    }
    const where = { id: userId, walletVersion: version };
    if (operation === "toggle") {
      const enabled = z.enum(["on", "off"]).parse(form.get("enabled")) === "on";
      if (owner.walletsEnabled === enabled) throw new WalletError();
      await tx.user.update({ where, data: { walletsEnabled: enabled, walletVersion: { increment: 1 } } });
      return;
    }
    const rows = await tx.financialAccount.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    const account = rows.find(row => row.id === form.get("id"));
    if (operation === "create" || operation === "edit") {
      const name = nameSchema.parse(form.get("name"));
      const kind = kindSchema.parse(form.get("kind"));
      const savingsOnly = form.get("purpose") === "savings";
      if (rows.some(row => row.name.toLowerCase() === name.toLowerCase() && (operation === "create" || row.id !== account?.id))) throw new WalletError("DUPLICATE");
      if (operation === "create") {
        if (rows.length >= 30) throw new WalletError("LIMIT");
        const opening = zeroOrMoney.parse(form.get("opening") || "0");
        await tx.financialAccount.create({ data: { userId, name, kind, savingsOnly,
          snapshotOn: form.get("basis")==="current" ? parseDate(todayInMalaysia()) : null, opening: opening === "0.00" ? null : opening, isDefault: !rows.length } });
      } else {
        if (!account) throw new WalletError();
        await tx.financialAccount.update({ where: { userId, id: account.id }, data: { name, kind, savingsOnly: form.has("purpose") ? savingsOnly : undefined } });
      }
    } else {
      if (!account) throw new WalletError();
      if (operation === "default") {
        await tx.financialAccount.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
        await tx.financialAccount.update({ where: { userId, id: account.id }, data: { isDefault: true } });
      } else {
        // Composite foreign keys prevent deletion while any records depend on this wallet.
        await tx.transactionUndo.deleteMany({ where: { userId, financialAccountId: account.id, expiresAt: { lte: new Date() } } });
        await tx.financialAccount.delete({ where: { userId, id: account.id } });
        const replacement = rows.find(r => r.id !== account.id);
        if (account.isDefault && replacement) await tx.financialAccount.update({ where: { userId, id: replacement.id }, data: { isDefault: true } });
      }
    }
    await tx.user.update({ where, data: { walletVersion: { increment: 1 } } });
  });
}
