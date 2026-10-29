import { CircleNotchIcon } from "@/components/ui/icons";

export default function AdminLoading() {
  return (
    <p role="status" className="flex items-center gap-2 py-10 text-[13.5px] text-muted-foreground">
      <CircleNotchIcon aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />Carregando…
    </p>
  );
}
