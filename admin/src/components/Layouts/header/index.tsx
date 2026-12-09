// Header — thanh tiêu đề trên cùng của admin dashboard
"use client";


import { useSidebarContext } from "../sidebar/sidebar-context";
import { MenuIcon } from "./icons";
import { Notification } from "./notification";
import { ThemeToggleSwitch } from "./theme-toggle";
import { UserInfo } from "./user-info";

export function Header() {
  const { toggleSidebar, isMobile } = useSidebarContext();

  return (
    <header className="border-stroke shadow-1 dark:border-stroke-dark dark:bg-gray-dark sticky top-0 z-30 flex min-w-0 items-center justify-between gap-2 border-b bg-white px-3 py-2.5 sm:px-5 sm:py-3 lg:px-7">
      <button
        onClick={toggleSidebar}
        className="dark:border-stroke-dark shrink-0 rounded-lg border px-1.5 py-1 lg:hidden dark:bg-[#020D1A] hover:dark:bg-[#FFFFFF1A]"
      >
        <MenuIcon />
        <span className="sr-only">Ẩn/Hiện Menu</span>
      </button>

      {isMobile && (
        <span className="2xsm:ml-3 ml-1 truncate text-base font-bold text-dark sm:text-lg max-[400px]:hidden dark:text-white">
          Pizza Genie
        </span>
      )}

      <div className="hidden min-w-0 lg:block">
        <h1 className="text-lg xl:text-xl text-dark mb-0.5 font-bold truncate dark:text-white">
          Quản trị
        </h1>
        <p className="text-xs xl:text-sm font-medium text-gray-500 truncate">Hệ thống quản trị Pizza Genie</p>
      </div>

      <div className="2xsm:gap-3 flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-4">


        <ThemeToggleSwitch />

        <Notification />

        <div className="shrink-0">
          <UserInfo />
        </div>
      </div>
    </header>
  );
}
