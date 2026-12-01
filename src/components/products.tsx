"use client";
import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { api, errorMessage } from "@/lib/client";
import { CATEGORIES, defaultChoice, GROUP_LABELS, MAX_TOPPINGS, money, type Ingredient, type NutritionProfile, type OptionGroup, type Product,
  type ProductNutrition, type ProductRecipe, type RecipeLine, type Topping } from "@/lib/domain";
import { SINGLE_SIZE, withDerivedNutrition } from "@/lib/nutrition";
import { Empty } from "./common";
import { DrinkImage } from "./menu";

type Editable = Pick<Product, "sku" | "name" | "description" | "price" | "category" | "image" | "active" | "groups" |
  "flavor" | "ingredients" | "toppings" | "maxToppings" | "nutrition" | "recipe">;
const blank: Editable = { sku: "", name: "", description: "", price: 0, category: "Trà sữa", image: "", active: true, groups: [] };
const defaults: Record<OptionGroup, Product["groups"][number]["choices"]> = {
  size: [{ code: "m", label: "Size M", extra: 0 }, { code: "l", label: "Size L", extra: 5000 }],
  sugar: [{ code: "normal", label: "Ngọt bình thường", extra: 0 }, { code: "less", label: "Ít ngọt", extra: 0 }, { code: "none", label: "Không thêm đường", extra: 0 }],
  ice: [{ code: "normal", label: "Đá bình thường", extra: 0 }, { code: "less", label: "Ít đá", extra: 0 }, { code: "none", label: "Không đá", extra: 0 }],
};

const blankNutrition: ProductNutrition = { source: "recipe", iceUnchanged: false, profiles: [] };

function NutritionEditor({ groups, value, change }: {
  groups: Product["groups"]; value?: ProductNutrition | null; change: (value: ProductNutrition) => void;
}) {
  const nutrition = value ?? blankNutrition;
  const sizes = groups.find(group => group.code === "size")?.choices ?? [{ code: undefined, label: "" }];
  const sugars = groups.find(group => group.code === "sugar")?.choices ?? [{ code: undefined, label: "" }];
  function updateProfile(size: string | undefined, sugar: string | undefined, kcal: string) {
    const profiles = nutrition.profiles.filter(profile => profile.size !== size || profile.sugar !== sugar);
    if (kcal !== "") profiles.push({ size, sugar, kcal: Number(kcal) });
    change({ ...nutrition, profiles });
  }
  return <fieldset className="editor-group">
    <legend>Calo theo khẩu phần</legend>
    <div className="filter-grid two">
      <label>Nguồn số liệu<select value={nutrition.source} onChange={event =>
        change({ ...nutrition, source: event.target.value as ProductNutrition["source"] })}>
        <option value="recipe">Công thức quán</option><option value="demo">Dữ liệu demo</option>
      </select></label>
      {groups.some(group => group.code === "ice") && <label className="check-label">
        <input type="checkbox" checked={nutrition.iceUnchanged} onChange={event => change({ ...nutrition, iceUnchanged: event.target.checked })} />
        Đổi mức đá giữ nguyên calo
      </label>}
    </div>
    <div className="filter-grid nutrition-grid">
      {sizes.flatMap((size, sizeIndex) => sugars.map((sugar, sugarIndex) => {
        const label = [size.label, sugar.label].filter(Boolean).join(" · ") || "Khẩu phần";
        return <label key={`${sizeIndex}-${sugarIndex}`}>{label} (kcal)
          <input type="number" min={0} max={5000} placeholder="Chưa có số liệu" value={nutrition.profiles.find(profile =>
            profile.size === size.code && profile.sugar === sugar.code)?.kcal ?? ""}
            onChange={event => updateProfile(size.code, sugar.code, event.target.value)} />
        </label>;
      }))}
    </div>
  </fieldset>;
}

function RecipeEditor({ groups, ingredients, value, change }: {
  groups: Product["groups"]; ingredients: Ingredient[]; value?: ProductRecipe | null; change: (value: ProductRecipe | null) => void;
}) {
  const recipe = value ?? { lines: [] };
  const sizes = groups.find(group => group.code === "size")?.choices ?? [{ code: SINGLE_SIZE, label: "Mỗi phần" }];
  const setLines = (lines: RecipeLine[]) => change(lines.length ? { ...recipe, lines } : null);
  const setLine = (index: number, patch: Partial<RecipeLine>) => setLines(recipe.lines.map((line, at) => at === index ? { ...line, ...patch } : line));
  return <fieldset className="editor-group">
    <legend>Công thức và calo tự tính</legend>
    <p className="metadata">Khai báo nguyên liệu mỗi phần. Calo từng size và mức đường tự tính từ bảng Nguyên liệu và tự cập nhật khi bảng đổi.</p>
    {recipe.lines.map((line, index) => <div className="option-edit" key={index}>
      <label>Nguyên liệu<select value={line.ingredient} required onChange={event => setLine(index, { ingredient: event.target.value })}>
        <option value="" disabled>Chọn nguyên liệu</option>
        {ingredients.map(row => <option key={row.code} value={row.code}>{row.name} ({row.kcalPer100} kcal/100)</option>)}
      </select></label>
      {sizes.map(size => <label key={size.code}>Gram · {size.label}
        <input type="number" min={0} max={2000} step="any" required value={line.grams[size.code] ?? ""}
          onChange={event => setLine(index, { grams: { ...line.grams, [size.code]: Number(event.target.value) } })} /></label>)}
      <label className="check-label"><input type="checkbox" checked={line.sugarScaled ?? false} onChange={event => setLine(index, { sugarScaled: event.target.checked })} /> Theo mức đường</label>
      <button type="button" className="icon-button" aria-label="Bỏ nguyên liệu" onClick={() => setLines(recipe.lines.filter((_, at) => at !== index))}><X size={17} /></button>
    </div>)}
    <button type="button" className="text-link" disabled={!ingredients.length} onClick={() => setLines([...recipe.lines, { ingredient: "", grams: {} }])}>Thêm nguyên liệu vào công thức</button>
    {!ingredients.length && <p className="metadata">Chưa có nguyên liệu. Hãy thêm ở mục Nguyên liệu và calo phía trên.</p>}
    {recipe.lines.length > 0 && groups.some(group => group.code === "ice") && <label className="check-label">
      <input type="checkbox" checked={recipe.iceUnchanged ?? false} onChange={event => change({ ...recipe, iceUnchanged: event.target.checked })} />
      Đổi mức đá giữ nguyên calo</label>}
  </fieldset>;
}

function IngredientsPanel({ ingredients, saved }: { ingredients: Ingredient[]; saved: () => Promise<void> }) {
  const [form, setForm] = useState<Ingredient>({ code: "", name: "", kcalPer100: 0, source: "recipe" });
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      await api("/api/ingredients", "POST", form);
      await saved();
      setForm({ code: "", name: "", kcalPer100: 0, source: "recipe" });
    } catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <details className="panel">
    <summary>Nguyên liệu và calo ({ingredients.length})</summary>
    <p className="metadata">Calo mỗi 100 g hoặc 100 ml. Sửa số ở đây sẽ cập nhật calo của mọi món dùng nguyên liệu này.</p>
    {ingredients.length > 0 && <div className="table-scroll"><table><thead><tr><th scope="col">Nguyên liệu</th><th scope="col">Mã</th><th scope="col">Kcal/100</th><th scope="col">Nguồn</th><th scope="col">Thao tác</th></tr></thead>
      <tbody>{ingredients.map(row => <tr key={row.code}><td>{row.name}</td><td>{row.code}</td><td>{row.kcalPer100}</td>
        <td>{row.source === "demo" ? "Demo" : "Công thức quán"}</td>
        <td><button type="button" className="text-link" onClick={() => setForm(row)}>Sửa</button></td></tr>)}</tbody></table></div>}
    <form className="stack" onSubmit={submit}>
      <div className="filter-grid">
        <label>Tên<input value={form.name} minLength={2} maxLength={60} required onChange={event => setForm({ ...form, name: event.target.value })} /></label>
        <label>Mã<input value={form.code} pattern="[a-z0-9\-]+" maxLength={24} required onChange={event => setForm({ ...form, code: event.target.value })} /></label>
        <label>Kcal mỗi 100 g/ml<input type="number" min={0} max={1000} required value={form.kcalPer100} onChange={event => setForm({ ...form, kcalPer100: Number(event.target.value) })} /></label>
        <label>Nguồn số liệu<select value={form.source} onChange={event => setForm({ ...form, source: event.target.value as Ingredient["source"] })}>
          <option value="recipe">Công thức quán</option><option value="demo">Dữ liệu demo</option></select></label>
      </div>
      {problem && <div className="alert" role="alert">{problem}</div>}
      <button className="button" type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu nguyên liệu"}</button>
    </form>
  </details>;
}

function ProductForm({ item, ingredients, onClose, saved }: { item?: Product; ingredients: Ingredient[]; onClose: () => void; saved: () => Promise<void> }) {
  const [form, setForm] = useState<Editable>(() => item ?? blank);
  const [included, setIncluded] = useState(() => item?.includedToppings?.join(", ") ?? "");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  function change<K extends keyof Editable>(field: K, value: Editable[K]) { setForm(current => ({ ...current, [field]: value })); }
  function setGroup(code: OptionGroup, choices: Product["groups"][number]["choices"],
    preferred = form.groups.find(row => row.code === code)?.defaultChoice) {
    change("groups", [...form.groups.filter(row => row.code !== code), { code, choices,
      defaultChoice: defaultChoice({ code, choices, defaultChoice: preferred }).code }]);
  }
  const toppings = form.toppings ?? [];
  const known = new Map(ingredients.map(row => [row.code, row]));
  const preview = form.recipe?.lines.length ? withDerivedNutrition({ ...form, id: "", stock: 0 } as Product, known).nutrition : undefined;
  const sizeLabels = new Map(form.groups.find(group => group.code === "size")?.choices.map(choice => [choice.code, choice.label]));
  const sugarLabels = new Map(form.groups.find(group => group.code === "sugar")?.choices.map(choice => [choice.code, choice.label]));
  function changeTopping(index: number, changeValues: Partial<Topping>) {
    change("toppings", toppings.map((topping, at) => at === index ? { ...topping, ...changeValues } : topping));
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      const validOption = (group: "size" | "sugar", code: NutritionProfile["size"]) => {
        const choices = form.groups.find(value => value.code === group)?.choices;
        return choices ? choices.some(choice => choice.code === code) : code === undefined;
      };
      const profiles = form.nutrition?.profiles.filter(profile => validOption("size", profile.size) && validOption("sugar", profile.sugar));
      const recipe = form.recipe?.lines.length ? form.recipe : null;
      // A recipe owns the numbers: stale manual or derived kcal is dropped so removing the recipe later cannot revive it.
      const nutrition = !recipe && form.nutrition && profiles?.length ? { ...form.nutrition, profiles } : null;
      const toppings = form.toppings?.map(({ kcal, ...topping }) => topping.ingredient ? topping : { ...topping, kcal });
      await api(item ? `/api/products/${item.id}` : "/api/products", item ? "PATCH" : "POST", {
        ...form, nutrition, recipe, toppings, includedToppings: included.split(",").map(value => value.trim()).filter(Boolean),
      });
      await saved();
      onClose();
    } catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <section className="panel product-edit"><div className="section-head"><h2>{item ? `Sửa ${item.name}` : "Thêm món"}</h2>
    <button type="button" className="icon-button" aria-label="Đóng biểu mẫu" onClick={onClose}><X size={20} /></button></div>
    <form className="stack" onSubmit={submit}>
      <div className="filter-grid">
        <label>Mã SKU<input value={form.sku} onChange={event => change("sku", event.target.value.toUpperCase())} pattern="[A-Z0-9\-]+" minLength={2} maxLength={18} required /></label>
        <label>Tên món<input value={form.name} onChange={event => change("name", event.target.value)} minLength={2} maxLength={80} required /></label>
        <label>Nhóm<select value={form.category} onChange={event => change("category", event.target.value)}>{CATEGORIES.map(value => <option key={value}>{value}</option>)}</select></label>
      </div>
      <div className="filter-grid two"><label>Giá (₫)<input type="number" value={form.price} onChange={event => change("price", Number(event.target.value))} min={0} max={10000000} required /></label>
        <label>Đường dẫn ảnh HTTPS hoặc ảnh mẫu<input value={form.image} onChange={event => change("image", event.target.value)} maxLength={300} /></label></div>
      <label>Mô tả món<textarea value={form.description} onChange={event => change("description", event.target.value)} maxLength={240} rows={2} /></label>
      <div className="filter-grid two">
        <label>Đặc điểm vị<input value={form.flavor ?? ""} onChange={event => change("flavor", event.target.value)} maxLength={240} /></label>
        <label>Thành phần do quán xác nhận<input value={form.ingredients ?? ""} onChange={event => change("ingredients", event.target.value)} maxLength={400} /></label>
      </div>
      <label className="check-label"><input type="checkbox" checked={form.active} onChange={event => change("active", event.target.checked)} /> Hiện món trong thực đơn</label>
      {(Object.keys(GROUP_LABELS) as OptionGroup[]).map(code => {
        const group = form.groups.find(row => row.code === code);
        return <fieldset className="editor-group" key={code}>
          <legend>{GROUP_LABELS[code]}</legend>
          <label className="check-label"><input type="checkbox" checked={Boolean(group)} onChange={event => event.target.checked ? setGroup(code, defaults[code]) :
            change("groups", form.groups.filter(row => row.code !== code))} /> Cho khách chọn</label>
          {group?.choices.map((choice, index) => <div className="option-edit" key={index}>
            <label>Mã<input value={choice.code} pattern="[a-z0-9\-]+" maxLength={24} required onChange={event => setGroup(code,
              group.choices.map((row, at) => at === index ? { ...row, code: event.target.value } : row),
              defaultChoice(group).code === choice.code ? event.target.value : group.defaultChoice)} /></label>
            <label>Tên hiển thị<input value={choice.label} maxLength={32} required onChange={event => setGroup(code,
              group.choices.map((row, at) => at === index ? { ...row, label: event.target.value } : row))} /></label>
            <label>Phụ thu (₫)<input type="number" min={0} max={10000000} value={choice.extra} required onChange={event => setGroup(code,
              group.choices.map((row, at) => at === index ? { ...row, extra: Number(event.target.value) } : row))} /></label>
            <button type="button" className="icon-button" disabled={group.choices.length <= 1} aria-label="Bỏ tùy chọn" onClick={() => setGroup(code, group.choices.filter((_, at) => at !== index))}><X size={17} /></button>
          </div>)}
          {group && <label>Mặc định<select value={defaultChoice(group).code} onChange={event => setGroup(code, group.choices, event.target.value)}>
            {group.choices.map((choice, index) => <option key={index} value={choice.code}>{choice.label || choice.code}</option>)}
          </select></label>}
          {group && group.choices.length < 6 && <button type="button" className="text-link" onClick={() => setGroup(code, [...group.choices, { code: "", label: "", extra: 0 }])}>Thêm tùy chọn</button>}
        </fieldset>;
      })}
      <RecipeEditor groups={form.groups} ingredients={ingredients} value={form.recipe} change={value => change("recipe", value)} />
      {form.recipe?.lines.length ? <fieldset className="editor-group"><legend>Calo tự tính</legend>
        {preview?.profiles.length ? <ul className="metadata">{preview.profiles.map((profile, index) => <li key={index}>
          {[sizeLabels.get(profile.size ?? ""), sugarLabels.get(profile.sugar ?? "")].filter(Boolean).join(" · ") || "Mỗi phần"}: {profile.kcal} kcal</li>)}</ul>
          : <p className="metadata">Chưa đủ dữ liệu để tính. Kiểm tra nguyên liệu, số gram từng size và mức đường (normal, less, none).</p>}
        </fieldset>
        : <NutritionEditor groups={form.groups} value={form.nutrition} change={value => change("nutrition", value)} />}
      <fieldset className="editor-group">
        <legend>Topping</legend>
        <div className="filter-grid two">
          <label>Topping có sẵn trong món<input value={included} onChange={event => setIncluded(event.target.value)} placeholder="Ví dụ: Trân châu đen, thạch dừa" /></label>
          <label>Số loại gọi thêm tối đa mỗi ly<input type="number" min={0} max={MAX_TOPPINGS} required value={form.maxToppings ?? MAX_TOPPINGS}
            onChange={event => change("maxToppings", Number(event.target.value))} /></label>
        </div>
        {toppings.map((topping, index) => <div className="topping-edit" key={index}>
          <div className="option-edit">
            <label>Mã topping<input value={topping.code} pattern="[a-z0-9\-]+" maxLength={24} required onChange={event => changeTopping(index, { code: event.target.value })} /></label>
            <label>Tên topping<input value={topping.label} maxLength={40} required onChange={event => changeTopping(index, { label: event.target.value })} /></label>
            <label>Giá thêm (₫)<input type="number" min={0} max={10000000} value={topping.extra} required onChange={event => changeTopping(index, { extra: Number(event.target.value) })} /></label>
            <button type="button" className="icon-button" aria-label={`Bỏ topping ${topping.label}`} onClick={() => change("toppings", toppings.filter((_, at) => at !== index))}><X size={17} /></button>
          </div>
          <div className="filter-grid">
            <label>Nguyên liệu tính calo<select value={topping.ingredient ?? ""} onChange={event => changeTopping(index, event.target.value
              ? { ingredient: event.target.value, grams: topping.grams ?? 0 } : { ingredient: undefined, grams: undefined })}>
              <option value="">Nhập kcal thủ công</option>
              {ingredients.map(row => <option key={row.code} value={row.code}>{row.name}</option>)}
            </select></label>
            {topping.ingredient ? <label>Gram mỗi phần<input type="number" min={0} max={2000} step="any" required value={topping.grams ?? ""}
              onChange={event => changeTopping(index, { grams: Number(event.target.value) })} /></label>
              : <label>Kcal mỗi phần topping<input type="number" min={0} max={5000} placeholder="Chưa có số liệu" value={topping.kcal ?? ""}
                onChange={event => changeTopping(index, { kcal: event.target.value === "" ? undefined : Number(event.target.value) })} /></label>}
            <label className="check-label"><input type="checkbox" checked={topping.available} onChange={event => changeTopping(index, { available: event.target.checked })} /> Còn bán {topping.label}</label>
          </div>
        </div>)}
        {toppings.length < 12 && <button type="button" className="text-link" onClick={() => change("toppings", [...toppings, { code: "", label: "", extra: 0, available: true }])}>Thêm topping</button>}
      </fieldset>
      {problem && <div className="alert" role="alert">{problem}</div>}
      <button className="button" type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu món"}</button>
    </form>
  </section>;
}

function StockForm({ item, onClose, saved }: { item: Product; onClose: () => void; saved: () => Promise<void> }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const previous = useRef<{ body: string; key: string }>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setProblem("");
    setBusy(true);
    try {
      const request = { delta: Number(data.get("delta")), reason: String(data.get("reason")).trim() };
      const body = JSON.stringify(request);
      if (previous.current?.body !== body) previous.current = { body, key: crypto.randomUUID() };
      await api(`/api/products/${item.id}/stock-adjustments`, "POST", { ...request, requestKey: previous.current.key });
      await saved();
      onClose();
    } catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <section className="panel product-edit"><div className="section-head"><h2>Điều chỉnh tồn · {item.name}</h2>
    <button type="button" className="icon-button" aria-label="Đóng biểu mẫu" onClick={onClose}><X size={20} /></button></div>
    <p>Tồn khả dụng hiện tại: {item.stock} ly. Nhập số dương để nhập thêm hoặc số âm để giảm tồn.</p>
    <form className="stack" onSubmit={submit}><label>Số ly thay đổi<input type="number" name="delta" min={-10000} max={10000} required /></label>
      <label>Lý do<input name="reason" minLength={2} maxLength={200} required /></label>
      {problem && <div className="alert" role="alert">{problem}</div>}
      <button className="button" disabled={busy}>Lưu điều chỉnh</button>
    </form>
  </section>;
}

function ToppingAvailability({ product, reload }: { product: Product; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function toggle(code: string, available: boolean) {
    setBusy(true);
    setProblem("");
    try {
      await api(`/api/products/${product.id}/topping-availability`, "PATCH", { code, available });
      await reload();
    } catch (error) { setProblem(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <details className="topping-status">
    <summary>Topping</summary>
    {product.toppings?.map(topping => <label key={topping.code} className="check-label">
      <input type="checkbox" checked={topping.available} disabled={busy} onChange={event => { void toggle(topping.code, event.target.checked); }} />
      Còn bán {topping.label}
    </label>)}
    {problem && <p className="alert" role="alert">{problem}</p>}
  </details>;
}

export function Products({ initial, ingredients: initialIngredients, owner }: { initial: Product[]; ingredients: Ingredient[]; owner: boolean }) {
  const [products, setProducts] = useState(initial);
  const [ingredients, setIngredients] = useState(initialIngredients);
  const [editing, setEditing] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const editItem = products.find(product => product.id === editing);
  const stockItem = products.find(product => product.id === adjusting);
  async function reload() { setProducts(await api<Product[]>("/api/products")); }
  async function reloadIngredients() { setIngredients(await api<Ingredient[]>("/api/ingredients")); await reload(); }
  return <>
    <div className="page-intro seller-intro"><div><h1>Sản phẩm</h1><p>Danh mục đồ uống và tồn khả dụng.</p></div>
      {owner && <button type="button" className="button" onClick={() => { setAdjusting(null); setEditing("new"); }}><Plus size={18} /> Thêm món</button>}
    </div>
    {owner && <IngredientsPanel ingredients={ingredients} saved={reloadIngredients} />}
    {editing && <ProductForm key={editing} item={editItem} ingredients={ingredients} onClose={() => setEditing(null)} saved={reload} />}
    {stockItem && <StockForm key={stockItem.id} item={stockItem} onClose={() => setAdjusting(null)} saved={reload} />}
    <section className="panel inventory-panel">
      {products.length ? <div className="table-scroll"><table><thead><tr><th scope="col">Món</th><th scope="col">Giá</th>
        <th scope="col">Tồn</th><th scope="col">Thực đơn</th>{owner && <th scope="col">Thao tác</th>}</tr></thead>
        <tbody>{products.map(product => <tr key={product.id}>
          <td><div className="inventory-product"><DrinkImage product={product} small /><div><strong>{product.name}</strong><small>{product.sku} · {product.category}</small></div></div></td>
          <td>{money(product.price)}</td><td>{product.stock} ly</td><td><span className={`status status-${!product.active ? "neutral" : !product.stock ? "red" : "teal"}`}>
            {!product.active ? "Đang ẩn" : !product.stock ? "Hết hàng" : "Đang bán"}</span>
            {Boolean(product.toppings?.length) && <ToppingAvailability product={product} reload={reload} />}
          </td>
          {owner && <td><div className="actions"><button type="button" className="text-link" onClick={() => { setAdjusting(null); setEditing(product.id); }}>Sửa</button>
            <button type="button" className="text-link" onClick={() => { setEditing(null); setAdjusting(product.id); }}>Chỉnh tồn</button></div></td>}
        </tr>)}</tbody></table></div> : <Empty title="Chưa có sản phẩm" text="Thêm món đầu tiên để mở thực đơn." />}
    </section>
  </>;
}
