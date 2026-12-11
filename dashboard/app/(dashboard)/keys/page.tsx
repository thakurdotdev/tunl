"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function KeysPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/dashboard#ssh-keys");
  }, [router]);
  return null;
}
