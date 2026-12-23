import leo from "../assets/images/leo.jpg";
import vikram from "../assets/images/vikram.jpg";
import jailer from "../assets/images/jailer.jpg";
import karuppu from "../assets/images/karuppu.jpg";
import jananayagan from "../assets/images/jananayagan.jpg";
import dc from "../assets/images/dc.jpg";
import benz from "../assets/images/benz.jpg";
import hero from "../assets/images/hero.jpg";

const ASSET_MAP = {
  "/assets/leo.jpg": leo,
  "/assets/vikram.jpg": vikram,
  "/assets/jailer.jpg": jailer,
  "/assets/karuppu.jpg": karuppu,
  "/assets/jananayagan.jpg": jananayagan,
  "/assets/dc.jpg": dc,
  "/assets/benz.jpg": benz,
  "/assets/hero.jpg": hero,
  leo,
  vikram,
  jailer,
  karuppu,
  jananayagan,
  dc,
  benz,
  hero,
};

export function resolveMovieImage(imagePath, slug = "", fallback = hero) {
  const raw = String(imagePath || "").trim();
  if (/^(https?:\/\/|data:)/i.test(raw)) {
    return raw;
  }
  const lowerRaw = raw.toLowerCase();
  if (ASSET_MAP[lowerRaw]) {
    return ASSET_MAP[lowerRaw];
  }
  const lowerSlug = String(slug || "").trim().toLowerCase();
  if (ASSET_MAP[lowerSlug]) {
    return ASSET_MAP[lowerSlug];
  }
  return fallback;
}

export { hero as heroBannerImage };
