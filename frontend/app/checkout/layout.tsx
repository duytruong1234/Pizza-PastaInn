import type { Metadata } from "next";
import "./checkout.css";

export const metadata: Metadata = {
  title: "Checkout - Pizza Genie",
  description: "Checkout your Pizza Genie order",
};

export default function CheckoutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
