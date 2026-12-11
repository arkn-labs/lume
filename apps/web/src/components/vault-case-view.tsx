"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { AddNote, CasePages } from "./case-pages";
import { artifactPlace, useArtifactMenus, useCaseArtifacts } from "./case-artifacts";
import { CaseShareDialog } from "./case-sharing";
import { sectionTab, sectionTabRow } from "./section-tabs";
import { CaseHonorarios, CaseLumePolicy, useCaseData } from "./case-collaboration";
import { useRouter } from "@/components/lume/canvas-navigation";
import { useCanvasActive } from "@/components/lume/canvas-host";
import { clearReads } from "@/components/lume/lume-reads";
import { useAskSig, useConversationBridge, useConversationList } from "@/components/lume/conversation-bridge";
import { useShell } from "@/components/shell/shell-context";
import { ArrowSquareInIcon, CaretRightIcon, ChatCircleIcon, CircleNotchIcon, FilePlusIcon, FolderLockIcon, FolderPlusIcon, FolderSimpleIcon, GavelIcon, MagnifyingGlassIcon, PencilLineIcon, PencilSimpleIcon, ShareNetworkIcon, SparkleIcon, TrashIcon, UsersThreeIcon, WalletIcon, WarningCircleIcon, XIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { MoreButton } from "@/components/ui/more-button";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Hint } from "@/components/ui/tooltip";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ViewToggle, useViewPreference } from "@/components/ui/view-toggle";
import { DocumentPagination, UploadControl, documentActions, usePolledDocuments } from "@/components/vault-files";
import { CaseDelete } from "@/components/vault-case-delete";
import { JudicialCaseLinks } from "@/components/judicial-case-links";
import { useModuleOpen } from "@/components/module-access";
import { DrivePanel } from "@/components/google/drive-panel";
import { useNewDocument } from "@/components/document/new-document";
import { ItemMenu } from "@/components/casos/item-card";
import { DriveCard, DriveCardGrid, DriveRow, FileMenu } from "@/components/casos/drive-items";
import { StatusText } from "@/components/canvas/canvas-controls";
import { viewTitle } from "@/components/canvas/canvas-page";
import { ContactProblem, useContactChecks, type ContactKey } from "@/components/contact-checks";
import { CaseAside } from "@/components/casos/case-aside";
import { useAskSignature } from "@/components/sign/ask-signature";
import { CaseDeadlines } from "@/components/casos/case-deadlines";
import { caseConversationRows, casePlace, sectionParam, type CasePanel, type CaseTab } from "@/components/casos/case-page-model";
import { CasePublicationTriage, PublicationTriageUnavailable } from "@/components/casos/publication-triage";
import { dayMonth, documentMeta, fileCount, isImage } from "@/components/casos/labels";
import { fileKind, type FileKind } from "@/components/inicio/drive-recents";
import { FolderAccessDialog, FolderAccessFields, visibilityNote, type FolderAccessValue } from './vault-folder-access';
import type { VaultCase, VaultDocument, VaultFolder } from "@/lib/vault";
import type { CaseArtifact } from "@/lib/case-artifacts";
import type { JudicialLink } from "@/components/judicial-common";
import { formatCnjNumber } from "@/lib/judicial/normalization/cnj";

export type { CaseSection } from "@/components/casos/case-page-model";

const tabLabels: [CaseTab, string][] = [['files', 'Arquivos'], ['conversations', 'Conversas'], ['notes', 'Notas'], ['triage', 'Análise de publicações']];
const tabHints: Record<CaseTab, string> = {
  files: 'As pastas e os arquivos do caso, com os documentos da Justisia ligados a ele.',
  conversations: 'Suas conversas com a Justisia que citaram este caso ou produziram documentos para ele.',
  notes: 'Minutas, pareceres e outros textos do caso.',
  triage: 'A Justisia lê as publicações novas dos processos deste caso e sugere o que fazer. Só você vê.',
};
const panelTitles: Record<CasePanel, string> = { processes: 'Processos vinculados', honorarios: 'Honorários' };

const matches = (needle: string, text: string) => !needle || text.toLocaleLowerCase('pt-BR').includes(needle);

/** One entry of Arquivos: a Cofre file or a Lume document, sorted together by date. */
type Entry = { key: string; at: string } & ({ kind: 'file'; document: VaultDocument } | { kind: 'artifact'; artifact: CaseArtifact });

export function VaultCaseView({ vaultCase, folders, path, initialDocuments, initialTotal, folderId, external = false, initialSection, initialTask }: {
  vaultCase: VaultCase;
  folders: VaultFolder[];
  path: VaultFolder[];
  initialDocuments: VaultDocument[];
  initialTotal: number;
  folderId: string | null;
  external?: boolean;
  initialSection?: string;
  initialTask?: string;
}) {
  const router = useRouter();
  // The files the Lume read stay lit until the person leaves the case (its place goes to the background or closes).
  const caseActive = useCanvasActive();
  useEffect(() => { if (!caseActive) clearReads(); }, [caseActive]);
  useEffect(() => () => clearReads(), []);
  const processesOpen = useModuleOpen('publications') && !external;
  const allowed = { processes: processesOpen };

  const query = `caseId=${encodeURIComponent(vaultCase.id)}&folderId=${folderId ? encodeURIComponent(folderId) : "root"}`;
  const { documents, setDocuments, refresh, firstPage, pagination } = usePolledDocuments(query, initialDocuments, initialTotal);
  const [fileView, setFileView] = useViewPreference('case-files', 'grid');
  const [noteView, setNoteView] = useViewPreference('case-notes', 'grid');

  const firstPlace = casePlace(initialSection, allowed);
  const [tab, setTab] = useState<CaseTab>(firstPlace.tab);
  const [panel, setPanel] = useState<CasePanel | null>(firstPlace.panel);
  const [sharing, setSharing] = useState(firstPlace.sharing);
  // "Pedir assinatura" in the header: the new envelope with this case chosen, asking which client when there are several.
  const askSignature = useAskSignature();
  const askSig = useAskSig();
  const [sectionSource, setSectionSource] = useState({ section: initialSection, task: initialTask });
  if (sectionSource.section !== initialSection || sectionSource.task !== initialTask) {
    // A new link to this same case (search, a notification) moves the page to what it names.
    const place = casePlace(initialSection, allowed);
    setSectionSource({ section: initialSection, task: initialTask });
    setTab(place.tab); setPanel(place.panel);
    if (place.sharing) setSharing(true);
  }
  const focusTasks = initialSection === 'tasks';

  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState('');
  const needle = filter.trim().toLocaleLowerCase('pt-BR');
  const [failure, setFailure] = useState("");
  const [folderName, setFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [savingFolder, setSavingFolder] = useState(false);
  const [folderAccess, setFolderAccess] = useState<FolderAccessValue>({ visibility: "public", memberIds: [] });
  const [accessFolder, setAccessFolder] = useState<VaultFolder | null>(null);
  const [accessChanges, setAccessChanges] = useState<Record<string, FolderAccessValue>>({});
  const [addedFolders, setAddedFolders] = useState<VaultFolder[]>([]);
  const [folderSeed, setFolderSeed] = useState(folders);
  const folderGeneration = useRef(0);
  useLayoutEffect(() => { ++folderGeneration.current; }, [folders]);
  if (folderSeed !== folders) {
    setFolderSeed(folders); setAddedFolders([]); setAccessChanges({});
    setAccessFolder(current => current ? folders.find(folder => folder.id === current.id && folder.owned) ?? null : null);
  }
  // Only this level's new folders, and only until the refreshed list from the server brings them.
  const shownFolders = [...folders, ...addedFolders.filter((added) => added.parentId === folderId && !folders.some((folder) => folder.id === added.id))]
    .map((folder) => ({ ...folder, ...accessChanges[folder.id] }));
  const [editing, setEditing] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const moreActions = useRef<HTMLButtonElement>(null);

  // The Lume's documents belong to the case, not to a folder: they join the case's first page of files.
  const artifacts = useCaseArtifacts(vaultCase.id);
  const artifactMenus = useArtifactMenus(vaultCase.id);
  const newDocument = useNewDocument({ caseId: vaultCase.id, onError: setFailure });
  const { retry, remove } = documentActions({
    onRetried: (documentId) => setDocuments((current) => current.map((item) => item.id === documentId ? { ...item, status: "queued", progress: 0, errorMessage: null } : item)),
    onDeleted: () => void refresh(),
    onError: setFailure,
  });

  const base = `/app/vault/cases/${vaultCase.id}`;
  const href = (target: string | null) => (target ? `${base}?folder=${encodeURIComponent(target)}` : base);
  const deleteProps = { caseId: vaultCase.id, name: vaultCase.name, documentCount: vaultCase.documentCount, onError: setFailure, onDeleted: () => { router.push("/app/vault?tab=casos"); router.refresh(); } };

  // What is on screen lives in the address, replaced in place: links can open it, and the tab always matches the URL.
  function show(nextTab: CaseTab, nextPanel: CasePanel | null = null) {
    setTab(nextTab); setPanel(nextPanel);
    const url = new URL(window.location.href);
    const section = sectionParam(nextTab, nextPanel);
    if (section) url.searchParams.set("section", section); else url.searchParams.delete("section");
    url.searchParams.delete("task");
    window.history.replaceState(null, "", url);
    if (nextTab !== "files" || nextPanel) { setCreatingFolder(false); setDriveOpen(false); }
  }

  function toggleFolderForm() {
    setFailure("");
    if (tab !== "files" || panel) { show("files"); setCreatingFolder(true); } else setCreatingFolder((value) => !value);
  }
  function toggleDrive() {
    if (tab !== "files" || panel) { show("files"); setDriveOpen(true); } else setDriveOpen((open) => !open);
  }
  function toggleSearch() {
    if (searching) { setSearching(false); setFilter(''); } else setSearching(true);
  }

  // The new folder joins the list as soon as the server answers; the page refresh that follows only
  // brings the rest up to date, so the person never waits on it to see the result.
  async function submitFolder(event: FormEvent) {
    event.preventDefault();
    const name = folderName.trim();
    if (!name || savingFolder) return;
    const generation = folderGeneration.current;
    setFailure("");
    setSavingFolder(true);
    try {
      const response = await fetch("/api/vault/folders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ caseId: vaultCase.id, name, parentId: folderId, visibility: folderAccess.visibility,
          memberIds: folderAccess.visibility === "restricted" ? folderAccess.memberIds : [] }),
      });
      const result = await response.json().catch(() => null) as { error?: string; folder?: VaultFolder } | null;
      if (generation !== folderGeneration.current) return;
      if (!response.ok || !result?.folder) {
        setFailure(result?.error ?? "Não foi possível criar a pasta.");
        return;
      }
      const created = result.folder;
      setAddedFolders((current) => [...current, created]);
      setFolderName("");
      setFolderAccess({ visibility: "public", memberIds: [] });
      setCreatingFolder(false);
      router.refresh();
    } catch {
      if (generation !== folderGeneration.current) return;
      setFailure("Não foi possível conectar. Confira sua conexão.");
    } finally {
      setSavingFolder(false);
    }
  }

  async function removeFolder(id: string) {
    setFailure("");
    const response = await fetch(`/api/vault/folders/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      setFailure(result?.error ?? "Não foi possível remover a pasta.");
      return;
    }
    setAddedFolders((current) => current.filter((folder) => folder.id !== id));
    router.refresh();
  }

  const lumeDocuments = !folderId && pagination.offset === 0 ? artifacts.items ?? [] : [];
  const entries: Entry[] = [
    ...documents.map((document) => ({ key: `file:${document.id}`, at: document.createdAt, kind: 'file' as const, document })),
    ...lumeDocuments.map((artifact) => ({ key: `${artifact.place}:${artifact.id}`, at: artifact.updatedAt, kind: 'artifact' as const, artifact })),
  ].filter((entry) => matches(needle, entry.kind === 'file' ? entry.document.name : entry.artifact.title))
    .sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
  const visibleFolders = shownFolders.filter((folder) => matches(needle, folder.name));
  const filesLoading = !folderId && artifacts.items === null && !artifacts.error && !documents.length && !shownFolders.length;

  const folderRow = (folder: VaultFolder) => <DriveRow key={folder.id} icon={folderIcon(folder)} title={folder.name} href={href(folder.id)}
    detail={[fileCount(folder.documentCount), visibilityNote(folder)].filter(Boolean).join(", ")}
    menu={<FolderMenu folder={folder} canRemove={folder.owned || !external} onAccess={() => setAccessFolder(folder)} onRemove={() => void removeFolder(folder.id)} />} />;
  const entryDetail = (entry: Entry) => entry.kind === 'file' ? documentMeta(entry.document) : <StatusText tone={entry.artifact.released && entry.artifact.place !== 'case-page' && entry.artifact.place !== 'vault' ? 'success' : 'muted'}>{artifactPlace(entry.artifact)}</StatusText>;
  const entryMenu = (entry: Entry) => entry.kind === 'file'
    ? <FileMenu document={entry.document} onRetry={() => void retry(entry.document.id)} onDelete={() => void remove(entry.document.id)} />
    : artifactMenus.menuFor(entry.artifact);
  const entryHref = (entry: Entry) => entry.kind === 'file' ? `/app/vault/files/${encodeURIComponent(entry.document.id)}` : entry.artifact.href;
  const entryTitle = (entry: Entry) => entry.kind === 'file' ? entry.document.name : entry.artifact.title;
  const failed = (entry: Entry) => entry.kind === 'file' && entry.document.status === 'failed';

  const filesTab = <section aria-label="Arquivos do caso" className="min-w-0">
    {creatingFolder && <form onSubmit={submitFolder} className="mb-4 grid gap-4 border-b pb-4 sm:grid-cols-2 sm:items-start">
      <div className="grid gap-1.5"><Label htmlFor="folder-name">Nome da pasta</Label><Input id="folder-name" autoFocus value={folderName} onChange={(event) => setFolderName(event.target.value)} maxLength={120} className="min-w-0" required /></div>
      <FolderAccessFields caseId={vaultCase.id} value={folderAccess} onChange={setFolderAccess} idPrefix="new-folder" />
      <div className="flex gap-2"><Button type="submit" disabled={!folderName.trim() || savingFolder || (folderAccess.visibility === "restricted" && !folderAccess.memberIds.length)}>{savingFolder && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}{savingFolder ? "Criando…" : "Criar pasta"}</Button>
        <Button type="button" variant="ghost" onClick={() => setCreatingFolder(false)}>Cancelar</Button></div>
    </form>}
    {driveOpen && <div className="mb-4"><DrivePanel initialCaseId={vaultCase.id} initialFolderId={folderId} onImported={firstPage} onClose={() => setDriveOpen(false)} /></div>}
    {artifactMenus.notice}
    {artifacts.error && !folderId && <div className="flex flex-wrap items-center gap-3 pb-3"><p role="alert" className="text-sm text-destructive">{artifacts.error}</p></div>}
    {filesLoading ? <p role="status" className="py-4 text-sm text-muted-foreground">Carregando arquivos…</p>
      : !visibleFolders.length && !entries.length ? <p className="py-8 text-sm text-muted-foreground">{needle ? 'Nada com esse nome aqui.' : folderId ? "Esta pasta está vazia." : "Nenhum arquivo neste caso ainda."}</p>
      : fileView === 'list' ? <div role="list" aria-label="Arquivos do caso">
        {visibleFolders.map(folderRow)}
        {entries.map((entry) => <DriveRow key={entry.key} kind={entryKind(entry)} title={entryTitle(entry)} href={entryHref(entry)} detail={entryDetail(entry)}
          at={entry.at} alert={failed(entry)} menu={entryMenu(entry)} />)}
      </div>
      : <div className="flex flex-col gap-4">
        {visibleFolders.length > 0 && <div role="list" aria-label="Pastas do caso">{visibleFolders.map(folderRow)}</div>}
        {entries.length > 0 && <DriveCardGrid label="Arquivos do caso">{entries.map((entry) => <DriveCard key={entry.key}
          kind={entryKind(entry)} title={entryTitle(entry)} href={entryHref(entry)}
          detail={entryDetail(entry)} alert={failed(entry)} menu={entryMenu(entry)} />)}</DriveCardGrid>}
      </div>}
    <div className="mt-4"><DocumentPagination {...pagination} /></div>
  </section>;

  const searchLabel = tab === 'notes' ? 'Procurar nas notas' : tab === 'conversations' ? 'Procurar nas conversas' : 'Procurar nos arquivos';
  const iconAction = (label: string, icon: ReactNode, onClick: () => void, pressed?: boolean) => <Hint label={label}>
    <Button variant="outline" size="icon-lg" aria-label={label} aria-pressed={pressed} onClick={onClick} className={cn(pressed && "bg-secondary-hover")}>{icon}</Button>
  </Hint>;

  return <div className="@container flex min-h-0 flex-1 flex-col">
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto @4xl:grid @4xl:grid-cols-[minmax(0,1fr)_300px] @4xl:grid-rows-[minmax(0,1fr)] @4xl:overflow-hidden">
      <div className="flex min-w-0 flex-col px-8 pt-6 pb-16 max-md:px-4 max-md:pt-5 max-md:pb-8 @4xl:overflow-y-auto">
        <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
          <Link href="/app/vault" className="rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Cofre</Link>
          <CaretRightIcon className="size-3.5" aria-hidden="true" />
          <Link href={base} className="max-w-56 truncate rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-current={folderId ? undefined : "page"}>{vaultCase.name}</Link>
          {path.map((folder, index) => (
            <span key={folder.id} className="flex items-center gap-1">
              <CaretRightIcon className="size-3.5" aria-hidden="true" />
              <Link href={href(folder.id)} aria-current={index === path.length - 1 ? "page" : undefined} className="max-w-48 truncate rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{folder.name}</Link>
            </span>
          ))}
        </nav>

        <header className="mt-3 flex flex-col gap-1.5 pb-6">
          <div className="flex items-start gap-1">
            {/* The record's name stays whole on a phone (DESIGN.md, "Mobile"). */}
            <h1 className={cn(viewTitle, "min-w-0 break-words")}>{vaultCase.name}</h1>
            <DropdownMenu modal={false}>
              <Hint label="Mais ações do caso" side="bottom"><DropdownMenuTrigger asChild><MoreButton ref={moreActions} label="Mais ações do caso" className="mt-0.5 md:mt-1.5" /></DropdownMenuTrigger></Hint>
              <DropdownMenuContent align="start" onCloseAutoFocus={event => { if (deleting) event.preventDefault(); }}>
                <DropdownMenuItem onSelect={() => setSharing(true)}><ShareNetworkIcon aria-hidden="true" />Compartilhar</DropdownMenuItem>
                {!external && <DropdownMenuItem onSelect={() => void askSignature.start({ caseId: vaultCase.id, subject: vaultCase.name })}><PencilLineIcon aria-hidden="true" />Pedir assinatura</DropdownMenuItem>}
                <DropdownMenuItem onSelect={() => setEditing(value => !value)}><PencilSimpleIcon aria-hidden="true" />{editing ? 'Fechar edição' : 'Editar caso'}</DropdownMenuItem>
                {processesOpen && <DropdownMenuItem onSelect={() => show(tab, 'processes')}><GavelIcon aria-hidden="true" />Processos vinculados</DropdownMenuItem>}
                <DropdownMenuItem onSelect={() => show(tab, 'honorarios')}><WalletIcon aria-hidden="true" />Honorários</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setPolicyOpen(true)}><SparkleIcon aria-hidden="true" />Permissão da Justisia</DropdownMenuItem>
                {!external && <DropdownMenuItem onSelect={toggleDrive}><ArrowSquareInIcon aria-hidden="true" />{driveOpen ? "Fechar Google Drive" : "Importar do Google Drive"}</DropdownMenuItem>}
                {!external && <><DropdownMenuSeparator /><DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}><TrashIcon aria-hidden="true" />Excluir caso</DropdownMenuItem></>}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button type="button" className="mt-0.5 ml-auto shrink-0 md:mt-1" onClick={() => void askSig('Resuma este caso')}>Pedir à Justisia</Button>
          </div>
          <CaseLine caseId={vaultCase.id} client={vaultCase.client.name} processes={processesOpen} />
        </header>

        {editing && <CaseDetailsForm vaultCase={vaultCase} onSaved={() => { setEditing(false); router.refresh(); }} onError={setFailure} />}

        <div className="pb-8"><CaseDeadlines caseId={vaultCase.id} focusTask={initialTask} /></div>

        <div className="flex items-center gap-1 shadow-[inset_0_-1px_0_var(--border)] max-sm:flex-col-reverse max-sm:items-stretch">
          <div role="group" aria-label="Seção do caso" className={cn(sectionTabRow, "min-w-0 flex-1 shadow-none max-sm:shadow-[inset_0_-1px_0_var(--border)]")}>
            {tabLabels.filter(([value]) => value !== 'triage' || processesOpen || tab === 'triage').map(([value, label]) => <Hint key={value} label={tabHints[value]} side="bottom" align="start">
              <button type="button" className={sectionTab(tab === value && !panel)} aria-pressed={tab === value && !panel} onClick={() => show(value)}>{label}</button>
            </Hint>)}
          </div>
          {!panel && tab !== 'triage' && <div className="flex shrink-0 items-center justify-end gap-0.5 pb-1 max-sm:pb-2">
            {iconAction(searching ? 'Fechar a busca' : searchLabel, <MagnifyingGlassIcon aria-hidden="true" />, toggleSearch, searching)}
            {tab === 'files' && <UploadControl iconOnly scope="case" caseId={vaultCase.id} folderId={folderId} onError={setFailure} onUploaded={() => void firstPage()} />}
            {tab === 'files' && !external && <Hint label={newDocument.busy ? 'Criando o documento…' : 'Novo documento'}>
              <Button variant="outline" size="icon-lg" aria-label="Novo documento" disabled={newDocument.busy} onClick={() => void newDocument.create()}>
                {newDocument.busy ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FilePlusIcon aria-hidden="true" />}</Button>
            </Hint>}
            {tab === 'files' && iconAction('Nova pasta', <FolderPlusIcon aria-hidden="true" />, toggleFolderForm, creatingFolder)}
            {tab === 'notes' && <AddNote compact caseId={vaultCase.id} folderId={folderId} onError={setFailure} />}
            {tab === 'files' && <ViewToggle className="ml-1" view={fileView} onChange={setFileView} />}
            {tab === 'notes' && <ViewToggle className="ml-1" view={noteView} onChange={setNoteView} />}
          </div>}
        </div>

        {searching && !panel && tab !== 'triage' && <div className="pt-4">
          <Input autoFocus type="search" aria-label={searchLabel} placeholder={searchLabel} value={filter} className="max-w-md"
            onChange={(event) => setFilter(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setSearching(false); setFilter(''); } }} />
        </div>}

        {failure && <p className="mt-4 flex items-start gap-2 text-sm text-destructive" role="alert"><WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{failure}</p>}

        <div className="min-w-0 pt-4">
          {panel ? <section aria-label={panelTitles[panel]} className="min-w-0">
            <div className="flex items-center justify-between gap-3 pb-2">
              <h2 className="font-heading text-[20px] tracking-[-0.015em]">{panelTitles[panel]}</h2>
              <Hint label="Voltar para a aba"><Button variant="ghost" size="icon" aria-label={`Fechar ${panelTitles[panel]}`} onClick={() => show(tab)}><XIcon aria-hidden="true" /></Button></Hint>
            </div>
            {panel === 'processes' && <JudicialCaseLinks caseId={vaultCase.id} />}
            {panel === 'honorarios' && <CaseHonorarios key={vaultCase.id} caseId={vaultCase.id} />}
          </section>
            : tab === 'files' ? filesTab
            : tab === 'notes' ? <CasePages caseId={vaultCase.id} folderId={folderId} view={noteView} filter={filter} />
            : tab === 'triage' ? (
              !processesOpen ? <PublicationTriageUnavailable external={external} />
                : caseActive && !policyOpen && <CasePublicationTriage key={vaultCase.id} caseId={vaultCase.id} onShowProcesses={() => show(tab, 'processes')} onShowPolicy={() => setPolicyOpen(true)} />
            )
            : <CaseConversations caseId={vaultCase.id} artifacts={artifacts.items} error={artifacts.error} filter={needle} />}
        </div>
      </div>

      <aside aria-label="Detalhes do caso" className="border-t border-border px-5 py-6 max-md:px-4 @4xl:overflow-y-auto @4xl:border-t-0 @4xl:border-l">
        <CaseAside caseId={vaultCase.id} focusTask={initialTask} focusTasks={focusTasks} sharing={sharing} onShare={() => setSharing(true)} />
      </aside>
    </div>

    <CaseShareDialog caseId={vaultCase.id} name={vaultCase.name} open={sharing} onOpenChange={setSharing} />
    {askSignature.dialog}
    <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
      <DialogContent>
        <DialogHeader><DialogTitle>Permissão da Justisia</DialogTitle><DialogDescription>{vaultCase.name}</DialogDescription></DialogHeader>
        <CaseLumePolicy caseId={vaultCase.id} />
      </DialogContent>
    </Dialog>
    {!external && <CaseDelete open={deleting} onOpenChange={setDeleting} returnFocusTo={moreActions} {...deleteProps} />}
    {accessFolder && <FolderAccessDialog key={accessFolder.id} caseId={vaultCase.id} folder={accessFolder} open onOpenChange={(open) => { if (!open) setAccessFolder(null); }} onSaved={(folder) => {
      setAccessChanges((current) => ({ ...current, [folder.id]: { visibility: folder.visibility, memberIds: folder.memberIds } }));
      router.refresh();
    }} />}
    {artifactMenus.overlays}
  </div>;
}

/** What a row or card draws for an entry: a Justisia document's sheet, or the file's type (an image by its media type too). */
function entryKind(entry: Entry): 'lume' | FileKind {
  if (entry.kind === 'artifact') return 'lume';
  const byName = fileKind(entry.document.name);
  return byName === 'file' && isImage(entry.document) ? 'image' : byName;
}

function folderIcon(folder: VaultFolder) {
  return folder.visibility === "private" ? FolderLockIcon : folder.visibility === "restricted" ? UsersThreeIcon : FolderSimpleIcon;
}

/**
 * The muted line under the title: the client and, when Processos is open to the owner, the linked
 * process number (mono) and its court. Only what the case and its links record; nothing is inferred.
 */
function CaseLine({ caseId, client, processes }: { caseId: string; client: string | null; processes: boolean }) {
  const parts: ReactNode[] = [];
  if (client) parts.push(<span key="client">{client}</span>);
  return processes ? <ProcessLine caseId={caseId} lead={parts} /> : parts.length ? <p className="text-[14px] text-muted-foreground">{parts}</p> : null;
}

function ProcessLine({ caseId, lead }: { caseId: string; lead: ReactNode[] }) {
  const links = useCaseData<{ links: JudicialLink[] }>(`/api/judicial/links?caseId=${encodeURIComponent(caseId)}&limit=20`);
  const link = links.data?.links.find((item) => item.status === 'active' && item.confirmation !== 'rejected');
  const number = link ? link.cnjNumber ? formatCnjNumber(link.cnjNumber) : link.nativeNumber : null;
  const parts = [...lead];
  if (link && number) parts.push(<span key="process">processo <span className="font-mono text-[12.5px]">{number}</span> no {link.courtName}</span>);
  if (!parts.length) return null;
  return <p className="flex flex-wrap items-baseline gap-x-1.5 text-[14px] text-muted-foreground">{parts.map((part, index) => <span key={index} className="contents">{index > 0 && <span aria-hidden="true">·</span>}{part}</span>)}</p>;
}

/**
 * Conversas: the person's conversations about this case, newest first. Those that cited it (an @mention
 * of the case or of a note, file or task in it, from `/api/cases/[caseId]/conversations`) and those that
 * produced one of its Lume documents, once each; the second line counts the documents or says it cited
 * the case. Titles come from the panel's live list, so a rename shows here too.
 */
function CaseConversations({ caseId, artifacts, error, filter }: { caseId: string; artifacts: CaseArtifact[] | null; error: string; filter: string }) {
  const bridge = useConversationBridge();
  const shell = useShell();
  const { conversations } = useConversationList();
  const cited = useCaseData<{ conversations: { id: string; title: string; updatedAt: string }[] }>(`/api/cases/${encodeURIComponent(caseId)}/conversations`);
  const citedList = cited.data?.conversations;
  const rows = useMemo(() => caseConversationRows(citedList ?? [], artifacts ?? [], conversations), [citedList, artifacts, conversations]);
  const shown = rows.filter((row) => matches(filter, row.title || 'Nova conversa'));
  function open(event: MouseEvent, id: string) {
    if (!bridge || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    bridge.select(id);
    shell?.setPanel('open');
  }
  // Either source failing still shows what the other found, under the error.
  const failure = error || cited.error;
  const loading = (!artifacts && !error) || (cited.loading && !cited.error);
  const alert = failure ? <p role="alert" className="py-4 text-sm text-destructive">{failure}</p> : null;
  if (loading) return <p role="status" className="py-4 text-sm text-muted-foreground">Carregando conversas…</p>;
  if (!rows.length) return alert ?? <p className="py-8 text-sm text-muted-foreground">Cite este caso numa conversa para vê-la aqui.</p>;
  if (!shown.length) return <>{alert}<p className="py-8 text-sm text-muted-foreground">Nenhuma conversa com esse nome.</p></>;
  return <>{alert}<div role="list" aria-label="Conversas do caso">{shown.map((row) => (
    <div role="listitem" key={row.id} className="relative -mx-3 flex min-h-14 min-w-0 items-center gap-3 rounded-md px-3 py-1.5 transition-colors duration-150 ease-(--ease) hover:bg-accent has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
      <ChatCircleIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <Link href={`/app/agents?conversationId=${encodeURIComponent(row.id)}&caseId=${encodeURIComponent(caseId)}`} onClick={(event) => open(event, row.id)}
          className="min-w-0 truncate text-sm font-medium outline-none after:absolute after:inset-0">{row.title || 'Nova conversa'}</Link>
        <span className="truncate text-[12.5px] text-muted-foreground">{row.documents === 0 ? 'Citou este caso' : row.documents === 1 ? '1 documento deste caso' : `${row.documents} documentos deste caso`}</span>
      </span>
      <RowDate at={row.at} />
    </div>
  ))}</div></>;
}

function RowDate({ at }: { at: string }) {
  return <time dateTime={at} suppressHydrationWarning className="shrink-0 font-mono text-[12.5px] text-muted-foreground">{dayMonth(at)}</time>;
}

/** A folder's "•••": who sees it (its creator) and removing it, after a confirmation. */
function FolderMenu({ folder, canRemove, onAccess, onRemove }: { folder: VaultFolder; canRemove: boolean; onAccess: () => void; onRemove: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (!folder.owned && !canRemove) return null;
  return <>
    <ItemMenu label={`Mais opções da pasta ${folder.name}`}>
      {folder.owned && <DropdownMenuItem onSelect={onAccess}>Quem vê a pasta</DropdownMenuItem>}
      {canRemove && <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>Remover pasta</DropdownMenuItem>}
    </ItemMenu>
    <AlertDialog open={confirming} onOpenChange={setConfirming}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remover a pasta {folder.name}?</AlertDialogTitle>
          <AlertDialogDescription>{folder.visibility !== "public" ? "Para preservar o acesso reservado, mova o conteúdo ou altere quem vê a pasta antes de removê-la. Pastas privadas ou restritas só podem ser removidas quando estão vazias." : "Os arquivos e as subpastas sobem um nível. Nada é excluído."}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={onRemove}>Remover pasta</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

function CaseDetailsForm({ vaultCase, onSaved, onError }: { vaultCase: VaultCase; onSaved: () => void; onError: (message: string) => void }) {
  const [name, setName] = useState(vaultCase.name);
  const [description, setDescription] = useState(vaultCase.description ?? "");
  const [client, setClient] = useState({
    name: vaultCase.client.name ?? "", document: vaultCase.client.document ?? "", email: vaultCase.client.email ?? "",
    phone: vaultCase.client.phone ?? "", notes: vaultCase.client.notes ?? "",
  });
  const [advanced, setAdvanced] = useState(Object.values(vaultCase.client).some(Boolean));
  const [busy, setBusy] = useState(false);
  const contacts = useContactChecks({ document: vaultCase.client.document, phone: vaultCase.client.phone });
  const contactProps = (key: ContactKey) => ({
    ...contacts.describe(key, `edit-client-${key}`),
    onBlur: (event: { currentTarget: HTMLInputElement }) => setClient({ ...client, [key]: contacts.leave(key, event.currentTarget.value) }),
  });

  async function save(event: FormEvent) {
    event.preventDefault();
    const invalid = contacts.verify({ document: client.document, phone: client.phone });
    if (invalid) { setAdvanced(true); requestAnimationFrame(() => document.getElementById(`edit-client-${invalid}`)?.focus()); return; }
    setBusy(true);
    onError("");
    const response = await fetch(`/api/vault/cases/${vaultCase.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: name.trim(), description: description.trim() || null, client }),
    });
    setBusy(false);
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      onError(result?.error ?? "Não foi possível salvar o caso.");
      return;
    }
    onSaved();
  }

  return (
    <form onSubmit={save} className="mb-6 grid gap-4 border-y py-5">
      <div className="grid gap-1.5"><Label htmlFor="edit-case-name">Título</Label><Input id="edit-case-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={180} required /></div>
      <div className="grid gap-1.5"><Label htmlFor="edit-case-description">Descrição</Label><Textarea id="edit-case-description" value={description} onChange={(event) => setDescription(event.target.value)} className="min-h-20 resize-y" maxLength={4000} /></div>
      <button type="button" className="flex min-h-11 w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8" aria-expanded={advanced} onClick={() => setAdvanced((value) => !value)}>
        <CaretRightIcon className={`size-4 transition-transform ${advanced ? "rotate-90" : ""}`} aria-hidden="true" />Dados do cliente (opcional)
      </button>
      {advanced && <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5"><Label htmlFor="edit-client-name">Nome</Label><Input id="edit-client-name" value={client.name} onChange={(event) => setClient({ ...client, name: event.target.value })} maxLength={180} /></div>
        <div className="grid gap-1.5"><Label htmlFor="edit-client-document">CPF ou CNPJ</Label><Input id="edit-client-document" inputMode="numeric" value={client.document} onChange={(event) => { setClient({ ...client, document: event.target.value }); contacts.clear("document"); }} maxLength={40} {...contactProps("document")} /><ContactProblem id="edit-client-document" message={contacts.problems.document} /></div>
        <div className="grid gap-1.5"><Label htmlFor="edit-client-email">E-mail</Label><Input id="edit-client-email" type="email" value={client.email} onChange={(event) => setClient({ ...client, email: event.target.value })} maxLength={200} /></div>
        <div className="grid gap-1.5"><Label htmlFor="edit-client-phone">Telefone</Label><Input id="edit-client-phone" type="tel" value={client.phone} onChange={(event) => { setClient({ ...client, phone: event.target.value }); contacts.clear("phone"); }} maxLength={40} {...contactProps("phone")} /><ContactProblem id="edit-client-phone" message={contacts.problems.phone} /></div>
        <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="edit-client-notes">Observações</Label><Textarea id="edit-client-notes" value={client.notes} onChange={(event) => setClient({ ...client, notes: event.target.value })} className="min-h-20 resize-y" maxLength={4000} /></div>
      </div>}
      <div><Button type="submit" disabled={busy}>{busy && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Salvar caso</Button></div>
    </form>
  );
}
