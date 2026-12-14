import React from "react";
import { Link } from "react-router-dom";

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-gray-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-semibold tracking-widest text-[#d68c45] uppercase">
          403 Forbidden
        </p>
        <h1 className="mt-3 text-2xl font-bold text-gray-900">
          Truy cập bị từ chối
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-gray-600">
          Bạn không có quyền truy cập khu vực quản trị. Vui lòng quay lại trang
          chủ hoặc đăng nhập bằng tài khoản quản trị viên.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-xl bg-[#1E2C34] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#2E424E]"
          >
            Quay về Trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}
