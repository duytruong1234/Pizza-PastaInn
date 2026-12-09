// Logo Pizza Genie (đồng bộ nhận diện với Website Khách hàng, không nền đen)
import { cn } from "@/lib/utils";

export function Logo({ isCollapsed }: { isCollapsed?: boolean }) {
  const imgStyle = {
    height: isCollapsed ? "26px" : "40px",
    width: "auto",
    maxWidth: isCollapsed ? "44px" : "180px",
    objectFit: "contain" as const,
  };

  return (
    <div
      className={cn(
        "flex items-center transition-all duration-300",
        isCollapsed ? "mx-auto w-[46px] justify-center" : "shrink-0"
      )}
    >
      <img
        src="/images/logo-light.png?v=2"
        alt="PizzaGenie Logo"
        style={imgStyle}
        className="block dark:hidden transition-all duration-300"
      />
      <img
        src="/images/logo.png?v=2"
        alt="PizzaGenie Logo"
        style={imgStyle}
        className="hidden dark:block transition-all duration-300"
      />
    </div>
  );
}
