import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Sheet } from "./Sheet";
import { Input } from "./Input";
import { Button } from "./Button";
import { banglaToAsciiDigits } from "../lib/bangla";
import {
  deleteProduct,
  uploadProductMedia,
  upsertProduct,
} from "../services/catalog";
import { useToast } from "../context/ToastContext";
import type { Product } from "../types/database";
import "./SheetForm.css";

interface ProductFormSheetProps {
  open: boolean;
  product: Product | null;
  onClose: () => void;
  onSaved: () => void;
}

const UNIT_OPTIONS = ["পিস", "কার্টন", "প্যাকেট", "কেজি", "ডজন", "লিটার", "বক্স"];

export function ProductFormSheet({
  open,
  product,
  onClose,
  onSaved,
}: ProductFormSheetProps) {
  const { showToast } = useToast();

  const [name, setName] = useState("");
  const [aliases, setAliases] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState("পিস");
  const [unitPrice, setUnitPrice] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [isActive, setIsActive] = useState(true);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (product) {
      setName(product.name);
      setAliases(product.aliases);
      setCategory(product.category);
      setUnit(product.unit || "পিস");
      setUnitPrice(product.unit_price !== null ? String(product.unit_price) : "");
      setImageUrl(product.image_url ?? "");
      setVideoUrl(product.video_url ?? "");
      setIsActive(product.is_active);
    } else {
      setName("");
      setAliases("");
      setCategory("");
      setUnit("পিস");
      setUnitPrice("");
      setImageUrl("");
      setVideoUrl("");
      setIsActive(true);
    }
  }, [open, product]);

  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingImage(true);
    try {
      const url = await uploadProductMedia(file, "images");
      setImageUrl(url);
      showToast("ছবি আপলোড হয়েছে");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ছবি আপলোড করা যায়নি।");
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleVideoFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingVideo(true);
    try {
      const url = await uploadProductMedia(file, "videos");
      setVideoUrl(url);
      showToast("ভিডিও আপলোড হয়েছে");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ভিডিও আপলোড করা যায়নি।");
    } finally {
      setUploadingVideo(false);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("প্রোডাক্টের নাম লিখুন।");
      return;
    }

    let parsedPrice: number | null = null;
    if (unitPrice.trim()) {
      const ascii = banglaToAsciiDigits(unitPrice).replace(/,/g, "").trim();
      const num = Number(ascii);
      if (!Number.isFinite(num) || num < 0) {
        setError("সঠিক দাম লিখুন (যেমন: 25 বা ২৫)।");
        return;
      }
      parsedPrice = num;
    }

    setSubmitting(true);
    try {
      await upsertProduct({
        id: product?.id,
        name,
        aliases,
        category,
        unit,
        unit_price: parsedPrice,
        image_url: imageUrl || null,
        video_url: videoUrl || null,
        is_active: isActive,
      });
      showToast(product ? "আপডেট হয়েছে" : "সেভ হয়েছে");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "প্রোডাক্ট সেভ করা যায়নি।");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!product) return;
    setSubmitting(true);
    setError(null);
    try {
      await deleteProduct(product.id);
      showToast("মুছে ফেলা হয়েছে");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "মুছে ফেলা যায়নি।");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      open={open}
      title={product ? "প্রোডাক্ট এডিট করুন" : "নতুন প্রোডাক্ট যোগ করুন"}
      onClose={onClose}
    >
      <form className="sheet-form" onSubmit={handleSubmit} noValidate>
        {error && (
          <div className="sheet-form__error" role="alert">
            {error}
          </div>
        )}

        <Input
          label="প্রোডাক্টের নাম"
          placeholder="যেমন: প্রাণ ম্যাংগো জুস ২৫০ মি.লি."
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <Input
          label="ডাকনাম / শর্ট নাম (AI ম্যাচিং-এর জন্য)"
          placeholder="যেমন: আমের জুস, ছোট ম্যাংগো, mango juice"
          hint="SR ভয়েসে যেসব কাছাকাছি নামে ডাকতে পারে তা কমা দিয়ে লিখুন"
          value={aliases}
          onChange={(e) => setAliases(e.target.value)}
        />

        <div className="product-form-row">
          <Input
            label="ক্যাটাগরি"
            placeholder="যেমন: জুস, চাল, স্ন্যাকস"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />

          <div className="field">
            <label className="field__label" htmlFor="prod-unit">
              ডিফল্ট ইউনিট
            </label>
            <select
              id="prod-unit"
              className="field__control"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            >
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Input
          label="একক দাম (টাকা)"
          type="text"
          inputMode="decimal"
          placeholder="যেমন: ২৫"
          value={unitPrice}
          onChange={(e) => setUnitPrice(e.target.value)}
        />

        <div className="field">
          <span className="field__label">প্রোডাক্টের ছবি</span>
          <div className="media-upload-row">
            <label className="media-upload-btn">
              {uploadingImage ? "আপলোড হচ্ছে..." : "ছবি আপলোড করুন"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                disabled={uploadingImage || submitting}
                onChange={(e) => void handleImageFile(e)}
                className="sr-only"
              />
            </label>
            {imageUrl && (
              <img
                src={imageUrl}
                alt="প্রিভিউ"
                className="media-preview-thumb"
              />
            )}
          </div>
          <input
            type="url"
            className="field__control"
            placeholder="অথবা ছবির লিংক পেস্ট করুন (https://...)"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            aria-label="ছবির লিংক"
          />
        </div>

        <div className="field">
          <span className="field__label">প্রোডাক্টের ভিডিও (ঐচ্ছিক)</span>
          <div className="media-upload-row">
            <label className="media-upload-btn">
              {uploadingVideo ? "আপলোড হচ্ছে..." : "ভিডিও আপলোড (≤২৫MB)"}
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                disabled={uploadingVideo || submitting}
                onChange={(e) => void handleVideoFile(e)}
                className="sr-only"
              />
            </label>
          </div>
          <input
            type="url"
            className="field__control"
            placeholder="অথবা YouTube / MP4 ভিডিও লিংক পেস্ট করুন"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            aria-label="ভিডিও লিংক"
          />
        </div>

        <label className="product-active-toggle">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          <span>স্টকে আছে (SR-রা মেমোতে যোগ করতে পারবে)</span>
        </label>

        <div className="sheet-form__actions">
          <Button
            type="submit"
            variant="primary"
            fullWidth
            loading={submitting}
            disabled={uploadingImage || uploadingVideo}
          >
            {product ? "আপডেট করুন" : "সেভ করুন"}
          </Button>
          {product && (
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={() => void handleDelete()}
            >
              মুছুন
            </Button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
