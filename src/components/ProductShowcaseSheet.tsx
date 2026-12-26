import { Sheet } from "./Sheet";
import { Button } from "./Button";
import { formatBDT } from "../lib/bangla";
import { getYouTubeEmbedUrl } from "../lib/video";
import type { Product } from "../types/database";

interface ProductShowcaseSheetProps {
  product: Product | null;
  isManager: boolean;
  onClose: () => void;
  onEdit?: (product: Product) => void;
}

export function ProductShowcaseSheet({
  product,
  isManager,
  onClose,
  onEdit,
}: ProductShowcaseSheetProps) {
  const youtubeEmbed = product?.video_url
    ? getYouTubeEmbedUrl(product.video_url)
    : null;

  return (
    <Sheet
      open={Boolean(product)}
      title={product?.name ?? "প্রোডাক্ট"}
      onClose={onClose}
    >
      {product && (
        <div className="showcase">
          {product.image_url && (
            <div className="showcase__media">
              <img
                src={product.image_url}
                alt={product.name}
                className="showcase__image"
              />
            </div>
          )}

          {product.video_url && (
            <div className="showcase__video-wrap">
              <p className="field__label">প্রোডাক্ট ভিডিও</p>
              {youtubeEmbed ? (
                <div className="showcase__iframe-box">
                  <iframe
                    src={youtubeEmbed}
                    title={`${product.name} ভিডিও`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <video
                  src={product.video_url}
                  controls
                  playsInline
                  preload="metadata"
                  className="showcase__video"
                />
              )}
            </div>
          )}

          <dl className="detail-grid">
            {product.category && (
              <div>
                <dt>ক্যাটাগরি</dt>
                <dd>{product.category}</dd>
              </div>
            )}
            <div>
              <dt>ইউনিট</dt>
              <dd>{product.unit}</dd>
            </div>
            {product.unit_price !== null && (
              <div>
                <dt>দাম</dt>
                <dd className="tabular-nums">
                  {formatBDT(product.unit_price)} / {product.unit}
                </dd>
              </div>
            )}
          </dl>

          {product.aliases && (
            <p className="field__hint">ডাকনাম: {product.aliases}</p>
          )}

          <div className="sheet-form__actions">
            {isManager && onEdit && (
              <Button
                variant="secondary"
                fullWidth
                onClick={() => {
                  const target = product;
                  onClose();
                  onEdit(target);
                }}
              >
                এডিট করুন
              </Button>
            )}
            <Button variant="primary" fullWidth onClick={onClose}>
              বন্ধ করুন
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
