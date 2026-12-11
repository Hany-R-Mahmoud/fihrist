import React from "react";
import { Toaster } from "@/components/ui/sonner";
import { LibraryCommandBar } from "@/components/LibraryCommandBar";
import { LibraryDialogs } from "@/components/LibraryDialogs";
import Home from "./Home";

export default function Library() {
  return (
    <>
      <Toaster />
      <Home />
      <LibraryCommandBar />
      <LibraryDialogs />
    </>
  );
}
