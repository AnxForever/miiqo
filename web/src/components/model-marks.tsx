import muse from "@/assets/muse.svg";
import openai from "@/assets/openai.svg";

/** Muse 官网的彩色标志，来源 https://muse.ai/images/landing/brand/muse-logo.svg */
export function MuseMark() {
  return <img src={muse} alt="" className="size-[88%] object-contain" />;
}

/** 官方标志包中的黑色 Blossom 自带留白，来源 https://openai.com/brand/ */
export function OpenAIMark() {
  return <img src={openai} alt="" className="size-full object-contain" />;
}
