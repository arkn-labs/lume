import { CanvasPage } from "@/components/canvas/canvas-page";

/** While the Drive opens: still, muted blocks where the title, the tabs, the folders and the cards go. */
export default function Loading() {
  return (
    <CanvasPage width="wide" className="md:gap-5 md:pt-9">
      <div role="status" aria-label="Carregando o Drive" className="flex flex-col gap-6">
        <span aria-hidden="true" className="h-9 w-32 rounded-md bg-muted/60" />
        <span aria-hidden="true" className="h-10 w-full max-w-md rounded-md bg-muted/60" />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => <span key={index} aria-hidden="true" className="h-14 rounded-lg bg-muted/60" />)}
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4 xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => <span key={index} aria-hidden="true" className="aspect-[4/5] rounded-lg bg-muted/60" />)}
        </div>
      </div>
    </CanvasPage>
  );
}
