"use client";

import { useState } from "react";
import { XarxesSidebar } from "./XarxesSidebar";

interface XarxesSocialsLayoutClientProps {
  children: React.ReactNode;
  visibleModules: string[];
}

export function XarxesSocialsLayoutClient({
  children,
  visibleModules,
}: XarxesSocialsLayoutClientProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-[calc(100vh-56px)] lg:h-screen overflow-hidden relative">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-[35] bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <XarxesSidebar
        visibleModules={visibleModules}
        mobileOpen={sidebarOpen}
        onMobileClose={() => setSidebarOpen(false)}
      />

      {/* Content */}
      <div className="flex flex-col flex-1 min-w-0 overflow-y-auto">
        <div className="px-16 py-20 lg:px-32 lg:py-28">
          {children}
        </div>
      </div>
    </div>
  );
}
