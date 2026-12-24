import { requirePageUser } from "@/lib/auth/session";
import { listCategories } from "@/lib/finance/dal";
import { MutationForm } from "@/components/finance/mutation-form";
import { CategoryMark } from "@/components/finance/category-mark";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";

export const metadata = { title: "Kategori — DuitFlow" };

function Fields({ name = "", type = "EXPENSE" }: { name?: string; type?: string }) {
  return <><label>Nama kategori<input name="name" defaultValue={name} maxLength={80} required /></label><label>Jenis kategori<select name="transactionType" defaultValue={type}><option value="EXPENSE">Perbelanjaan</option><option value="INCOME">Pendapatan</option></select></label></>;
}

export default async function CategoriesPage() {
  const user = await requirePageUser();
  const categories = await listCategories(user.id);
  return <>
    <header className="workspace-heading">
      <h1 className="account-title">Kategori</h1>
      <a className="button" href="#tambah-kategori"><Icon name="plus" size={17} />Tambah kategori</a>
    </header>
    <div className="manage-layout">
      <div className="manage-records">
        {(["EXPENSE", "INCOME"] as const).map((type) => {
          const group = categories.filter((category) => category.transactionType === type);
          const title = type === "INCOME" ? "Pendapatan" : "Perbelanjaan";
          return <section className="account-card" key={type} aria-label={title}>
            <h2 className="category-heading">{title}<span>{group.length}</span></h2>
            {group.length ? group.map((category) => <section key={category.id} aria-label={`Kategori ${category.name}`}>
              <details className="category-editor"><summary>
                <CategoryMark name={category.name} income={type === "INCOME"} />
                <strong>{category.name}</strong><Icon name="edit" size={16} />
              </summary>
                <MutationForm operation="updateCategory" id={category.id}><Fields name={category.name} type={category.transactionType} /></MutationForm>
                <MutationForm operation="deleteCategory" id={category.id} label="Padam kategori" destructive />
              </details>
            </section>) : <div className="empty-hint"><WalletMascot mood="planning" /><p>Belum ada kategori.</p></div>}
          </section>;
        })}
      </div>
      <section className="account-card manage-create" id="tambah-kategori" tabIndex={-1}>
        <h2><Icon name="plus" />Tambah kategori</h2>
        <MutationForm operation="createCategory" label="Tambah kategori"><Fields /></MutationForm>
      </section>
    </div>
  </>;
}
