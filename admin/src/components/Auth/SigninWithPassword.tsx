// Trang đăng nhập — gọi API backend Pizza để xác thực admin
"use client";

import { EmailIcon, PasswordIcon } from "@/assets/icons";
import { loginAdmin, getToken, setAdminTokenCookie } from "@/lib/auth";
import { getApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import InputGroup from "../FormElements/InputGroup";
import { Checkbox } from "../FormElements/checkbox";

function sanitizeCallbackUrl(raw: string | null): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return trimmed;
  }
  return "/";
}

export default function SigninWithPassword() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshUser } = useAuth();
  const [data, setData] = useState({
    email: "",
    password: "",
    remember: false,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Đồng bộ cookie nếu phiên cũ đang lưu ở localStorage nhưng chưa có cookie proxy
  useEffect(() => {
    const existingToken = getToken();
    if (existingToken) {
      setAdminTokenCookie(existingToken, true);
      const callbackURL = sanitizeCallbackUrl(searchParams.get("callbackUrl"));
      router.replace(callbackURL);
    }
  }, [router, searchParams]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setData({
      ...data,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    const emailTrimmed = data.email.trim();
    if (!emailTrimmed) {
      const msg = "Vui lòng nhập email quản trị";
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      const msg = "Định dạng email không hợp lệ";
      setError(msg);
      toast.error(msg);
      return;
    }
    if (!data.password) {
      const msg = "Vui lòng nhập mật khẩu";
      setError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);

    try {
      const callbackURL = sanitizeCallbackUrl(searchParams.get("callbackUrl"));

      // Gọi API backend Pizza Genie để đăng nhập
      await loginAdmin(emailTrimmed, data.password, data.remember);

      // Refresh auth context
      await refreshUser();

      router.push(callbackURL);
      router.refresh();
      toast.success("Đăng nhập thành công");
    } catch (err: unknown) {
      const message = getApiErrorMessage(err, "Đăng nhập thất bại, vui lòng thử lại");
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <InputGroup
        type="email"
        label="Email"
        className="mb-4 [&_input]:py-3.75"
        placeholder="Nhập email quản trị"
        name="email"
        handleChange={handleChange}
        value={data.email}
        icon={<EmailIcon />}
      />

      <InputGroup
        type="password"
        label="Mật khẩu"
        className="mb-5 [&_input]:py-3.75"
        placeholder="Nhập mật khẩu"
        name="password"
        handleChange={handleChange}
        value={data.password}
        icon={<PasswordIcon />}
      />

      <div className="mb-6 flex items-center justify-between gap-2 py-2 font-medium">
        <Checkbox
          label="Ghi nhớ tài khoản"
          name="remember"
          withIcon="check"
          minimal
          radius="md"
          onChange={(e) =>
            setData({
              ...data,
              remember: e.target.checked,
            })
          }
        />
      </div>

      <div className="mb-4.5">
        <button
          type="submit"
          disabled={loading}
          className="hover:bg-opacity-90 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary p-4 font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-70"
        >
          Đăng nhập
          {loading && (
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-solid border-white border-t-transparent" />
          )}
        </button>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
    </form>
  );
}
