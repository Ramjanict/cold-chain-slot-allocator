"use client";

import React from "react";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type ModalHeaderTone = "default" | "destructive";

const TONE_ICON_STYLES: Record<ModalHeaderTone, string> = {
  default: "bg-blue-50 border-blue-100 text-blue-600",
  destructive: "bg-rose-50 border-rose-100 text-rose-600",
};

interface ModalHeaderProps {
  title: React.ReactNode;
  subtitle: React.ReactNode;
  icon?: React.ReactNode;
  tone?: ModalHeaderTone;
  className?: string;
}

export function ModalHeader({
  title,
  subtitle,
  icon,
  tone = "default",
  className,
}: ModalHeaderProps) {
  return (
    <DialogHeader
      className={cn(
        "flex flex-row items-start gap-3.5 space-y-0 border-b border-slate-100 pb-4 pr-10",
        className,
      )}
    >
      {icon && (
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ",
            TONE_ICON_STYLES[tone],
          )}
        >
          {icon}
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{subtitle}</DialogDescription>
      </div>
    </DialogHeader>
  );
}
