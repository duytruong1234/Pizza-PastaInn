// Trang đăng nhập admin Pizza Genie
import Signin from "@/components/Auth/Signin";
import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = {
  title: "Đăng nhập - Pizza Genie Admin",
};

export default function SignIn() {
  return (
    <div className="flex min-h-screen flex-wrap items-center">
      <div className="w-full xl:w-1/2">
        <div className="mx-auto w-full max-w-[570px] p-4 sm:p-12.5 xl:p-15">
          <Signin />
        </div>
      </div>

      <div className="hidden w-full p-6 xl:block xl:w-1/2">
        <div className="custom-gradient-1 overflow-hidden rounded-2xl px-15 pt-12.5 dark:bg-dark-2! dark:bg-none">
          <div className="mb-10 inline-block">
            <img
              src="/images/logo-light.png?v=2"
              alt="PizzaGenie Logo"
              className="block dark:hidden h-12 w-auto object-contain"
            />
            <img
              src="/images/logo.png?v=2"
              alt="PizzaGenie Logo"
              className="hidden dark:block h-12 w-auto object-contain"
            />
          </div>
          <p className="mb-3 text-xl font-medium text-dark dark:text-white">
            Đăng nhập Quản trị viên
          </p>

          <h1 className="mb-4 text-2xl font-bold text-dark dark:text-white sm:text-heading-3">
            Chào mừng quay trở lại!
          </h1>

          <p className="w-full max-w-[375px] font-medium text-dark-4 dark:text-dark-6">
            Vui lòng đăng nhập bằng tài khoản quản trị để quản lý hệ thống Pizza Genie
          </p>

          <div className="mt-31">
            <Image
              src={"/images/grids/grid-02.svg"}
              alt="Background"
              width={405}
              height={325}
              className="mx-auto dark:opacity-30"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
