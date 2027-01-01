import { getTranslations } from "@/lib/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { listCategories } from "@/lib/finance/dal";
import { MutationForm } from "@/components/finance/mutation-form";
import { CategoryMark } from "@/components/finance/category-mark";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Appearance } from "./appearance";
import { Icon } from "@/components/icon";

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Kategori — DuitFlow") };
}

async function Fields({ name = "", type = "EXPENSE" }: { name?: string; type?: string }) {
  const t = await getTranslations();
  return <><label>{t("Nama kategori")}<input name="name" defaultValue={name} maxLength={80} required /></label><label>{t("Jenis kategori")}<select name="transactionType" defaultValue={type}><option value="EXPENSE">{t("Perbelanjaan")}</option><option value="INCOME">{t("Pendapatan")}</option></select></label></>;
}

export default async function CategoriesPage() {
  const t = await getTranslations();
  const user = await requirePageUser();
  const categories = await listCategories(user.id);
  return <>
    <header className="workspace-heading">
      <h1 className="account-title">{t.language === "en" ? "Categories" : "Kategori"}</h1>
      <a className="button" href="#tambah-kategori"><Icon name="plus" size={17} />{t("Tambah kategori")}</a>
    </header>
    <div className="manage-layout">
      <div className="manage-records">
        {(["EXPENSE", "INCOME"] as const).map((type) => {
          const group = categories.filter((category) => category.transactionType === type);
          const title = type === "INCOME" ? t("Pendapatan") : t("Perbelanjaan");
          return <section className="account-card" key={type} aria-label={title}>
            <h2 className="category-heading">{title}<span>{group.length}</span></h2>
            {group.length ? group.map((category) => <section key={category.id} aria-label={t("Kategori {0}", t.category(category.name, category.id))}>
              <details className="category-editor"><summary>
                <CategoryMark style={category} name={category.name} income={type === "INCOME"} />
                <strong>{t.category(category.name, category.id)}</strong><Icon name="edit" size={16} />
              </summary>
                <MutationForm operation="updateCategory" id={category.id}><Fields name={category.name} type={category.transactionType} /><Appearance {...category} income={type==="INCOME"}/></MutationForm>
                <MutationForm operation="deleteCategory" id={category.id} label={t("Padam kategori")} destructive />
              </details>
            </section>) : <div className="empty-hint"><WalletMascot mood="planning" /><p>{t("Belum ada kategori.")}</p></div>}
          </section>;
        })}
      </div>
      <section className="account-card manage-create" id="tambah-kategori" tabIndex={-1}>
        <h2><Icon name="plus" />{t("Tambah kategori")}</h2>
        <MutationForm operation="createCategory" label={t("Tambah kategori")}><Fields /><Appearance/></MutationForm>
      </section>
    </div>
  </>;
}
