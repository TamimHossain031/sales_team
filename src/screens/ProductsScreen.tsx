import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { EmptyState, ErrorState, SkeletonList } from "../components/States";
import { ProductFormSheet } from "../components/ProductFormSheet";
import { ProductShowcaseSheet } from "../components/ProductShowcaseSheet";
import { useAuth } from "../context/AuthContext";
import { formatBDT } from "../lib/bangla";
import { fetchProducts } from "../services/catalog";
import type { Product } from "../types/database";
import "./AllLeadsScreen.css";
import "./ProductsScreen.css";

export function ProductsScreen() {
  const { isManager } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const [showcaseProduct, setShowcaseProduct] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchProducts(!isManager);
      setProducts(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "প্রোডাক্ট তালিকা লোড করা যায়নি।",
      );
    } finally {
      setLoading(false);
    }
  }, [isManager]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category.trim()) set.add(p.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== "all" && p.category.trim() !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.aliases.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, category]);

  return (
    <AppShell>
      <div className="screen-header">
        <h1 className="screen-header__title">প্রোডাক্ট ক্যাটালগ</h1>
        {isManager && (
          <Button
            variant="primary"
            onClick={() => {
              setEditingProduct(null);
              setFormOpen(true);
            }}
          >
            + নতুন প্রোডাক্ট
          </Button>
        )}
      </div>

      <div className="leads-controls">
        <Input
          label="প্রোডাক্ট খুঁজুন"
          type="search"
          placeholder="নাম বা ডাকনাম লিখুন..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {categories.length > 0 && (
          <div className="filter-chips" role="group" aria-label="ক্যাটাগরি">
            <button
              type="button"
              className={`filter-chip ${category === "all" ? "filter-chip--active" : ""}`}
              aria-pressed={category === "all"}
              onClick={() => setCategory("all")}
            >
              সব
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`filter-chip ${category === cat ? "filter-chip--active" : ""}`}
                aria-pressed={category === cat}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="কোনো প্রোডাক্ট পাওয়া যায়নি"
          description={
            isManager
              ? "দোকানদারকে দেখাতে ও AI ভয়েস মেমোর জন্য প্রোডাক্ট যোগ করুন।"
              : "ম্যানেজার প্রোডাক্ট যোগ করলে এখানে দেখা যাবে।"
          }
          actionLabel={isManager ? "+ নতুন প্রোডাক্ট" : undefined}
          onAction={
            isManager
              ? () => {
                  setEditingProduct(null);
                  setFormOpen(true);
                }
              : undefined
          }
        />
      ) : (
        <div className="products-grid">
          {filtered.map((product) => (
            <button
              key={product.id}
              type="button"
              className="product-card"
              onClick={() => setShowcaseProduct(product)}
            >
              <div className="product-card__media">
                {product.image_url ? (
                  <img
                    src={product.image_url}
                    alt={product.name}
                    className="product-card__img"
                    loading="lazy"
                  />
                ) : (
                  <span className="product-card__placeholder">ছবি নেই</span>
                )}
                {product.video_url && (
                  <span className="product-card__badge">▶ ভিডিও</span>
                )}
              </div>
              <div className="product-card__body">
                <span className="product-card__name">{product.name}</span>
                {product.category && (
                  <span className="product-card__meta">{product.category}</span>
                )}
                {product.unit_price !== null ? (
                  <span className="product-card__price tabular-nums">
                    {formatBDT(product.unit_price)} / {product.unit}
                  </span>
                ) : (
                  <span className="product-card__meta">{product.unit}</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      <ProductShowcaseSheet
        product={showcaseProduct}
        isManager={isManager}
        onClose={() => setShowcaseProduct(null)}
        onEdit={(p) => {
          setEditingProduct(p);
          setFormOpen(true);
        }}
      />

      {isManager && (
        <ProductFormSheet
          open={formOpen}
          product={editingProduct}
          onClose={() => setFormOpen(false)}
          onSaved={() => void load()}
        />
      )}
    </AppShell>
  );
}
