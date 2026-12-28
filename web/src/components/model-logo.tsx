import { VendorAvatar } from "@/components/admin-ui/vendor-avatar";
import { modelVendor } from "@/constants/vendors";
import { cn } from "@/lib/utils";

/** 选择器与创作首页共用厂商识别规则。旧模型没有 vendor 时依次检查标识和显示名。 */
export function ModelLogo({
  modelKey,
  vendor,
  name,
  className,
}: {
  modelKey?: string;
  vendor?: string;
  name: string;
  className?: string;
}) {
  const label = name || modelKey || "";
  const brand = modelVendor({ key: modelKey ?? "", label, vendor });
  if (!brand && !label) return null;
  return (
    <VendorAvatar
      vendor={brand}
      data-vendor={brand}
      name={label}
      seed={modelKey}
      aria-hidden="true"
      className={cn(
        "shrink-0 border-0 shadow-none [&_svg]:size-[68%]!",
        brand === "openai" && "overflow-hidden [&_img]:scale-150",
        !brand && "text-[10px]",
        className,
      )}
    />
  );
}
