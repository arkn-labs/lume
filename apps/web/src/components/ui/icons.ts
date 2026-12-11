import { createElement, forwardRef, type ForwardRefExoticComponent, type RefAttributes } from "react";
import type { Icon, IconProps as PhosphorIconProps } from "@phosphor-icons/react";
import {
  ArchiveIcon as PhArchive,
  ArrowClockwiseIcon as PhArrowClockwise,
  ArrowCounterClockwiseIcon as PhArrowCounterClockwise,
  ArrowDownIcon as PhArrowDown,
  ArrowLeftIcon as PhArrowLeft,
  ArrowRightIcon as PhArrowRight,
  ArrowSquareInIcon as PhArrowSquareIn,
  ArrowSquareOutIcon as PhArrowSquareOut,
  ArrowUUpLeftIcon as PhArrowUUpLeft,
  ArrowUUpRightIcon as PhArrowUUpRight,
  ArrowUpIcon as PhArrowUp,
  ArrowUpRightIcon as PhArrowUpRight,
  ArrowsClockwiseIcon as PhArrowsClockwise,
  ArrowsInIcon as PhArrowsIn,
  ArrowsOutIcon as PhArrowsOut,
  AtIcon as PhAt,
  BellIcon as PhBell,
  BookOpenIcon as PhBookOpen,
  BookOpenTextIcon as PhBookOpenText,
  BooksIcon as PhBooks,
  BriefcaseIcon as PhBriefcase,
  BrowserIcon as PhBrowser,
  BugIcon as PhBug,
  CalculatorIcon as PhCalculator,
  CalendarBlankIcon as PhCalendarBlank,
  CalendarDotIcon as PhCalendarDot,
  CalendarDotsIcon as PhCalendarDots,
  CameraIcon as PhCamera,
  CaretDownIcon as PhCaretDown,
  CaretLeftIcon as PhCaretLeft,
  CaretRightIcon as PhCaretRight,
  CaretUpDownIcon as PhCaretUpDown,
  CaretUpIcon as PhCaretUp,
  ChatCircleIcon as PhChatCircle,
  ChatIcon as PhChat,
  ChatTextIcon as PhChatText,
  ChatsIcon as PhChats,
  CheckCircleIcon as PhCheckCircle,
  CheckIcon as PhCheck,
  CheckSquareIcon as PhCheckSquare,
  CircleDashedIcon as PhCircleDashed,
  CircleIcon as PhCircle,
  CircleNotchIcon as PhCircleNotch,
  ClipboardTextIcon as PhClipboardText,
  ClockCounterClockwiseIcon as PhClockCounterClockwise,
  ClockIcon as PhClock,
  ColumnsIcon as PhColumns,
  CopyIcon as PhCopy,
  CreditCardIcon as PhCreditCard,
  DotsSixVerticalIcon as PhDotsSixVertical,
  DotsThreeIcon as PhDotsThree,
  DownloadSimpleIcon as PhDownloadSimple,
  EnvelopeIcon as PhEnvelope,
  EnvelopeOpenIcon as PhEnvelopeOpen,
  EnvelopeSimpleIcon as PhEnvelopeSimple,
  EraserIcon as PhEraser,
  EyeIcon as PhEye,
  EyeSlashIcon as PhEyeSlash,
  FileAudioIcon as PhFileAudio,
  FileDocIcon as PhFileDoc,
  FileIcon as PhFile,
  FileImageIcon as PhFileImage,
  FileMagnifyingGlassIcon as PhFileMagnifyingGlass,
  FilePdfIcon as PhFilePdf,
  FilePlusIcon as PhFilePlus,
  FilePptIcon as PhFilePpt,
  FileTextIcon as PhFileText,
  FileVideoIcon as PhFileVideo,
  FileXlsIcon as PhFileXls,
  FilesIcon as PhFiles,
  FlaskIcon as PhFlask,
  FolderIcon as PhFolder,
  FolderLockIcon as PhFolderLock,
  FolderPlusIcon as PhFolderPlus,
  FolderSimpleIcon as PhFolderSimple,
  FolderUserIcon as PhFolderUser,
  FoldersIcon as PhFolders,
  FunnelIcon as PhFunnel,
  GavelIcon as PhGavel,
  GearSixIcon as PhGearSix,
  GlobeIcon as PhGlobe,
  GridFourIcon as PhGridFour,
  HardDriveIcon as PhHardDrive,
  HourglassIcon as PhHourglass,
  HouseIcon as PhHouse,
  ImageIcon as PhImage,
  InfoIcon as PhInfo,
  KanbanIcon as PhKanban,
  KeyIcon as PhKey,
  LightbulbIcon as PhLightbulb,
  LightningIcon as PhLightning,
  ListBulletsIcon as PhListBullets,
  ListChecksIcon as PhListChecks,
  ListIcon as PhList,
  ListNumbersIcon as PhListNumbers,
  LockIcon as PhLock,
  MagnifyingGlassIcon as PhMagnifyingGlass,
  MegaphoneIcon as PhMegaphone,
  MicrophoneIcon as PhMicrophone,
  MinusCircleIcon as PhMinusCircle,
  MonitorIcon as PhMonitor,
  MoonIcon as PhMoon,
  NewspaperIcon as PhNewspaper,
  NotePencilIcon as PhNotePencil,
  NotebookIcon as PhNotebook,
  PaperPlaneRightIcon as PhPaperPlaneRight,
  PaperPlaneTiltIcon as PhPaperPlaneTilt,
  PaperclipIcon as PhPaperclip,
  PencilLineIcon as PhPencilLine,
  PencilSimpleIcon as PhPencilSimple,
  PencilSimpleLineIcon as PhPencilSimpleLine,
  PlayIcon as PhPlay,
  PlugIcon as PhPlug,
  PlusIcon as PhPlus,
  PulseIcon as PhPulse,
  PushPinIcon as PhPushPin,
  QuestionIcon as PhQuestion,
  QuotesIcon as PhQuotes,
  ScalesIcon as PhScales,
  ScrollIcon as PhScroll,
  ShareNetworkIcon as PhShareNetwork,
  ShieldCheckIcon as PhShieldCheck,
  ShieldIcon as PhShield,
  SidebarSimpleIcon as PhSidebarSimple,
  SignOutIcon as PhSignOut,
  SlidersHorizontalIcon as PhSlidersHorizontal,
  SparkleIcon as PhSparkle,
  SquareIcon as PhSquare,
  SquaresFourIcon as PhSquaresFour,
  StackIcon as PhStack,
  StarIcon as PhStar,
  SunIcon as PhSun,
  TableIcon as PhTable,
  TextBIcon as PhTextB,
  TextHTwoIcon as PhTextHTwo,
  TextItalicIcon as PhTextItalic,
  TrashIcon as PhTrash,
  TrayIcon as PhTray,
  TreeStructureIcon as PhTreeStructure,
  UploadSimpleIcon as PhUploadSimple,
  UserCheckIcon as PhUserCheck,
  UserCircleIcon as PhUserCircle,
  UserIcon as PhUser,
  UserPlusIcon as PhUserPlus,
  UsersIcon as PhUsers,
  UsersThreeIcon as PhUsersThree,
  WalletIcon as PhWallet,
  WarningCircleIcon as PhWarningCircle,
  WifiSlashIcon as PhWifiSlash,
  XIcon as PhX,
} from "@phosphor-icons/react/ssr";

/**
 * The weights the build keeps (scripts/phosphor-weights.ts drops the others from Phosphor's files),
 * so another weight would draw nothing: `regular`, and `fill` for a solid glyph such as the stop button.
 */
type IconProps = Omit<PhosphorIconProps, "weight"> & { weight?: "regular" | "fill" };

/** An icon component of the office: Phosphor, regular weight, sized by a `size-*` class and drawn in the text color. */
export type AppIcon = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>;

const labelled = (props: IconProps) => Object.keys(props).some((key) => key.startsWith("aria-") || key === "role" || key === "alt");

/**
 * Phosphor's server-safe icon (it reads no context, so it renders in server and client components) with the defaults
 * the office expects: 24px until a `size-*` class or a parent rule sizes it (16px in rows and buttons, 14px in tabs
 * and chips, 18px in the phone's top bar), and hidden from screen readers unless it is given a name or a role.
 */
function officeIcon(Base: Icon, name: string): AppIcon {
  const OfficeIcon = forwardRef<SVGSVGElement, IconProps>((props, ref) =>
    createElement(Base, { size: 24, ...(labelled(props) ? null : { "aria-hidden": true }), ...props, ref }));
  OfficeIcon.displayName = name;
  return OfficeIcon;
}

export const ArchiveIcon = /* @__PURE__ */ officeIcon(PhArchive, "ArchiveIcon");
export const ArrowClockwiseIcon = /* @__PURE__ */ officeIcon(PhArrowClockwise, "ArrowClockwiseIcon");
export const ArrowCounterClockwiseIcon = /* @__PURE__ */ officeIcon(PhArrowCounterClockwise, "ArrowCounterClockwiseIcon");
export const ArrowDownIcon = /* @__PURE__ */ officeIcon(PhArrowDown, "ArrowDownIcon");
export const ArrowLeftIcon = /* @__PURE__ */ officeIcon(PhArrowLeft, "ArrowLeftIcon");
export const ArrowRightIcon = /* @__PURE__ */ officeIcon(PhArrowRight, "ArrowRightIcon");
export const ArrowSquareInIcon = /* @__PURE__ */ officeIcon(PhArrowSquareIn, "ArrowSquareInIcon");
export const ArrowSquareOutIcon = /* @__PURE__ */ officeIcon(PhArrowSquareOut, "ArrowSquareOutIcon");
export const ArrowUUpLeftIcon = /* @__PURE__ */ officeIcon(PhArrowUUpLeft, "ArrowUUpLeftIcon");
export const ArrowUUpRightIcon = /* @__PURE__ */ officeIcon(PhArrowUUpRight, "ArrowUUpRightIcon");
export const ArrowUpIcon = /* @__PURE__ */ officeIcon(PhArrowUp, "ArrowUpIcon");
export const ArrowUpRightIcon = /* @__PURE__ */ officeIcon(PhArrowUpRight, "ArrowUpRightIcon");
export const ArrowsClockwiseIcon = /* @__PURE__ */ officeIcon(PhArrowsClockwise, "ArrowsClockwiseIcon");
export const ArrowsInIcon = /* @__PURE__ */ officeIcon(PhArrowsIn, "ArrowsInIcon");
export const ArrowsOutIcon = /* @__PURE__ */ officeIcon(PhArrowsOut, "ArrowsOutIcon");
export const AtIcon = /* @__PURE__ */ officeIcon(PhAt, "AtIcon");
export const BellIcon = /* @__PURE__ */ officeIcon(PhBell, "BellIcon");
export const BookOpenIcon = /* @__PURE__ */ officeIcon(PhBookOpen, "BookOpenIcon");
export const BookOpenTextIcon = /* @__PURE__ */ officeIcon(PhBookOpenText, "BookOpenTextIcon");
export const BooksIcon = /* @__PURE__ */ officeIcon(PhBooks, "BooksIcon");
export const BriefcaseIcon = /* @__PURE__ */ officeIcon(PhBriefcase, "BriefcaseIcon");
export const BrowserIcon = /* @__PURE__ */ officeIcon(PhBrowser, "BrowserIcon");
export const BugIcon = /* @__PURE__ */ officeIcon(PhBug, "BugIcon");
export const CalculatorIcon = /* @__PURE__ */ officeIcon(PhCalculator, "CalculatorIcon");
export const CalendarBlankIcon = /* @__PURE__ */ officeIcon(PhCalendarBlank, "CalendarBlankIcon");
export const CalendarDotIcon = /* @__PURE__ */ officeIcon(PhCalendarDot, "CalendarDotIcon");
export const CalendarDotsIcon = /* @__PURE__ */ officeIcon(PhCalendarDots, "CalendarDotsIcon");
export const CameraIcon = /* @__PURE__ */ officeIcon(PhCamera, "CameraIcon");
export const CaretDownIcon = /* @__PURE__ */ officeIcon(PhCaretDown, "CaretDownIcon");
export const CaretLeftIcon = /* @__PURE__ */ officeIcon(PhCaretLeft, "CaretLeftIcon");
export const CaretRightIcon = /* @__PURE__ */ officeIcon(PhCaretRight, "CaretRightIcon");
export const CaretUpDownIcon = /* @__PURE__ */ officeIcon(PhCaretUpDown, "CaretUpDownIcon");
export const CaretUpIcon = /* @__PURE__ */ officeIcon(PhCaretUp, "CaretUpIcon");
export const ChatCircleIcon = /* @__PURE__ */ officeIcon(PhChatCircle, "ChatCircleIcon");
export const ChatIcon = /* @__PURE__ */ officeIcon(PhChat, "ChatIcon");
export const ChatTextIcon = /* @__PURE__ */ officeIcon(PhChatText, "ChatTextIcon");
export const ChatsIcon = /* @__PURE__ */ officeIcon(PhChats, "ChatsIcon");
export const CheckCircleIcon = /* @__PURE__ */ officeIcon(PhCheckCircle, "CheckCircleIcon");
export const CheckIcon = /* @__PURE__ */ officeIcon(PhCheck, "CheckIcon");
export const CheckSquareIcon = /* @__PURE__ */ officeIcon(PhCheckSquare, "CheckSquareIcon");
export const CircleDashedIcon = /* @__PURE__ */ officeIcon(PhCircleDashed, "CircleDashedIcon");
export const CircleIcon = /* @__PURE__ */ officeIcon(PhCircle, "CircleIcon");
export const CircleNotchIcon = /* @__PURE__ */ officeIcon(PhCircleNotch, "CircleNotchIcon");
export const ClipboardTextIcon = /* @__PURE__ */ officeIcon(PhClipboardText, "ClipboardTextIcon");
export const ClockCounterClockwiseIcon = /* @__PURE__ */ officeIcon(PhClockCounterClockwise, "ClockCounterClockwiseIcon");
export const ClockIcon = /* @__PURE__ */ officeIcon(PhClock, "ClockIcon");
export const ColumnsIcon = /* @__PURE__ */ officeIcon(PhColumns, "ColumnsIcon");
export const CopyIcon = /* @__PURE__ */ officeIcon(PhCopy, "CopyIcon");
export const CreditCardIcon = /* @__PURE__ */ officeIcon(PhCreditCard, "CreditCardIcon");
export const DotsSixVerticalIcon = /* @__PURE__ */ officeIcon(PhDotsSixVertical, "DotsSixVerticalIcon");
export const DotsThreeIcon = /* @__PURE__ */ officeIcon(PhDotsThree, "DotsThreeIcon");
export const DownloadSimpleIcon = /* @__PURE__ */ officeIcon(PhDownloadSimple, "DownloadSimpleIcon");
export const EnvelopeIcon = /* @__PURE__ */ officeIcon(PhEnvelope, "EnvelopeIcon");
export const EnvelopeOpenIcon = /* @__PURE__ */ officeIcon(PhEnvelopeOpen, "EnvelopeOpenIcon");
export const EnvelopeSimpleIcon = /* @__PURE__ */ officeIcon(PhEnvelopeSimple, "EnvelopeSimpleIcon");
export const EraserIcon = /* @__PURE__ */ officeIcon(PhEraser, "EraserIcon");
export const EyeIcon = /* @__PURE__ */ officeIcon(PhEye, "EyeIcon");
export const EyeSlashIcon = /* @__PURE__ */ officeIcon(PhEyeSlash, "EyeSlashIcon");
export const FileAudioIcon = /* @__PURE__ */ officeIcon(PhFileAudio, "FileAudioIcon");
export const FileDocIcon = /* @__PURE__ */ officeIcon(PhFileDoc, "FileDocIcon");
export const FileIcon = /* @__PURE__ */ officeIcon(PhFile, "FileIcon");
export const FileImageIcon = /* @__PURE__ */ officeIcon(PhFileImage, "FileImageIcon");
export const FileMagnifyingGlassIcon = /* @__PURE__ */ officeIcon(PhFileMagnifyingGlass, "FileMagnifyingGlassIcon");
export const FilePdfIcon = /* @__PURE__ */ officeIcon(PhFilePdf, "FilePdfIcon");
export const FilePlusIcon = /* @__PURE__ */ officeIcon(PhFilePlus, "FilePlusIcon");
export const FilePptIcon = /* @__PURE__ */ officeIcon(PhFilePpt, "FilePptIcon");
export const FileTextIcon = /* @__PURE__ */ officeIcon(PhFileText, "FileTextIcon");
export const FileVideoIcon = /* @__PURE__ */ officeIcon(PhFileVideo, "FileVideoIcon");
export const FileXlsIcon = /* @__PURE__ */ officeIcon(PhFileXls, "FileXlsIcon");
export const FilesIcon = /* @__PURE__ */ officeIcon(PhFiles, "FilesIcon");
export const FlaskIcon = /* @__PURE__ */ officeIcon(PhFlask, "FlaskIcon");
export const FolderIcon = /* @__PURE__ */ officeIcon(PhFolder, "FolderIcon");
export const FolderLockIcon = /* @__PURE__ */ officeIcon(PhFolderLock, "FolderLockIcon");
export const FolderPlusIcon = /* @__PURE__ */ officeIcon(PhFolderPlus, "FolderPlusIcon");
export const FolderSimpleIcon = /* @__PURE__ */ officeIcon(PhFolderSimple, "FolderSimpleIcon");
export const FolderUserIcon = /* @__PURE__ */ officeIcon(PhFolderUser, "FolderUserIcon");
export const FoldersIcon = /* @__PURE__ */ officeIcon(PhFolders, "FoldersIcon");
export const FunnelIcon = /* @__PURE__ */ officeIcon(PhFunnel, "FunnelIcon");
export const GavelIcon = /* @__PURE__ */ officeIcon(PhGavel, "GavelIcon");
export const GearSixIcon = /* @__PURE__ */ officeIcon(PhGearSix, "GearSixIcon");
export const GlobeIcon = /* @__PURE__ */ officeIcon(PhGlobe, "GlobeIcon");
export const GridFourIcon = /* @__PURE__ */ officeIcon(PhGridFour, "GridFourIcon");
export const HardDriveIcon = /* @__PURE__ */ officeIcon(PhHardDrive, "HardDriveIcon");
export const HourglassIcon = /* @__PURE__ */ officeIcon(PhHourglass, "HourglassIcon");
export const HouseIcon = /* @__PURE__ */ officeIcon(PhHouse, "HouseIcon");
export const ImageIcon = /* @__PURE__ */ officeIcon(PhImage, "ImageIcon");
export const InfoIcon = /* @__PURE__ */ officeIcon(PhInfo, "InfoIcon");
export const KanbanIcon = /* @__PURE__ */ officeIcon(PhKanban, "KanbanIcon");
export const KeyIcon = /* @__PURE__ */ officeIcon(PhKey, "KeyIcon");
export const LightbulbIcon = /* @__PURE__ */ officeIcon(PhLightbulb, "LightbulbIcon");
export const LightningIcon = /* @__PURE__ */ officeIcon(PhLightning, "LightningIcon");
export const ListBulletsIcon = /* @__PURE__ */ officeIcon(PhListBullets, "ListBulletsIcon");
export const ListChecksIcon = /* @__PURE__ */ officeIcon(PhListChecks, "ListChecksIcon");
export const ListIcon = /* @__PURE__ */ officeIcon(PhList, "ListIcon");
export const ListNumbersIcon = /* @__PURE__ */ officeIcon(PhListNumbers, "ListNumbersIcon");
export const LockIcon = /* @__PURE__ */ officeIcon(PhLock, "LockIcon");
export const MagnifyingGlassIcon = /* @__PURE__ */ officeIcon(PhMagnifyingGlass, "MagnifyingGlassIcon");
export const MegaphoneIcon = /* @__PURE__ */ officeIcon(PhMegaphone, "MegaphoneIcon");
export const MicrophoneIcon = /* @__PURE__ */ officeIcon(PhMicrophone, "MicrophoneIcon");
export const MinusCircleIcon = /* @__PURE__ */ officeIcon(PhMinusCircle, "MinusCircleIcon");
export const MonitorIcon = /* @__PURE__ */ officeIcon(PhMonitor, "MonitorIcon");
export const MoonIcon = /* @__PURE__ */ officeIcon(PhMoon, "MoonIcon");
export const NewspaperIcon = /* @__PURE__ */ officeIcon(PhNewspaper, "NewspaperIcon");
export const NotePencilIcon = /* @__PURE__ */ officeIcon(PhNotePencil, "NotePencilIcon");
export const NotebookIcon = /* @__PURE__ */ officeIcon(PhNotebook, "NotebookIcon");
export const PaperPlaneRightIcon = /* @__PURE__ */ officeIcon(PhPaperPlaneRight, "PaperPlaneRightIcon");
export const PaperPlaneTiltIcon = /* @__PURE__ */ officeIcon(PhPaperPlaneTilt, "PaperPlaneTiltIcon");
export const PaperclipIcon = /* @__PURE__ */ officeIcon(PhPaperclip, "PaperclipIcon");
export const PencilLineIcon = /* @__PURE__ */ officeIcon(PhPencilLine, "PencilLineIcon");
export const PencilSimpleIcon = /* @__PURE__ */ officeIcon(PhPencilSimple, "PencilSimpleIcon");
export const PencilSimpleLineIcon = /* @__PURE__ */ officeIcon(PhPencilSimpleLine, "PencilSimpleLineIcon");
export const PlayIcon = /* @__PURE__ */ officeIcon(PhPlay, "PlayIcon");
export const PlugIcon = /* @__PURE__ */ officeIcon(PhPlug, "PlugIcon");
export const PlusIcon = /* @__PURE__ */ officeIcon(PhPlus, "PlusIcon");
export const PulseIcon = /* @__PURE__ */ officeIcon(PhPulse, "PulseIcon");
export const PushPinIcon = /* @__PURE__ */ officeIcon(PhPushPin, "PushPinIcon");
export const QuestionIcon = /* @__PURE__ */ officeIcon(PhQuestion, "QuestionIcon");
export const QuotesIcon = /* @__PURE__ */ officeIcon(PhQuotes, "QuotesIcon");
export const ScalesIcon = /* @__PURE__ */ officeIcon(PhScales, "ScalesIcon");
export const ScrollIcon = /* @__PURE__ */ officeIcon(PhScroll, "ScrollIcon");
export const ShareNetworkIcon = /* @__PURE__ */ officeIcon(PhShareNetwork, "ShareNetworkIcon");
export const ShieldCheckIcon = /* @__PURE__ */ officeIcon(PhShieldCheck, "ShieldCheckIcon");
export const ShieldIcon = /* @__PURE__ */ officeIcon(PhShield, "ShieldIcon");
export const SidebarSimpleIcon = /* @__PURE__ */ officeIcon(PhSidebarSimple, "SidebarSimpleIcon");
export const SignOutIcon = /* @__PURE__ */ officeIcon(PhSignOut, "SignOutIcon");
export const SlidersHorizontalIcon = /* @__PURE__ */ officeIcon(PhSlidersHorizontal, "SlidersHorizontalIcon");
export const SparkleIcon = /* @__PURE__ */ officeIcon(PhSparkle, "SparkleIcon");
export const SquareIcon = /* @__PURE__ */ officeIcon(PhSquare, "SquareIcon");
export const SquaresFourIcon = /* @__PURE__ */ officeIcon(PhSquaresFour, "SquaresFourIcon");
export const StackIcon = /* @__PURE__ */ officeIcon(PhStack, "StackIcon");
export const StarIcon = /* @__PURE__ */ officeIcon(PhStar, "StarIcon");
export const SunIcon = /* @__PURE__ */ officeIcon(PhSun, "SunIcon");
export const TableIcon = /* @__PURE__ */ officeIcon(PhTable, "TableIcon");
export const TextBIcon = /* @__PURE__ */ officeIcon(PhTextB, "TextBIcon");
export const TextHTwoIcon = /* @__PURE__ */ officeIcon(PhTextHTwo, "TextHTwoIcon");
export const TextItalicIcon = /* @__PURE__ */ officeIcon(PhTextItalic, "TextItalicIcon");
export const TrashIcon = /* @__PURE__ */ officeIcon(PhTrash, "TrashIcon");
export const TrayIcon = /* @__PURE__ */ officeIcon(PhTray, "TrayIcon");
export const TreeStructureIcon = /* @__PURE__ */ officeIcon(PhTreeStructure, "TreeStructureIcon");
export const UploadSimpleIcon = /* @__PURE__ */ officeIcon(PhUploadSimple, "UploadSimpleIcon");
export const UserCheckIcon = /* @__PURE__ */ officeIcon(PhUserCheck, "UserCheckIcon");
export const UserCircleIcon = /* @__PURE__ */ officeIcon(PhUserCircle, "UserCircleIcon");
export const UserIcon = /* @__PURE__ */ officeIcon(PhUser, "UserIcon");
export const UserPlusIcon = /* @__PURE__ */ officeIcon(PhUserPlus, "UserPlusIcon");
export const UsersIcon = /* @__PURE__ */ officeIcon(PhUsers, "UsersIcon");
export const UsersThreeIcon = /* @__PURE__ */ officeIcon(PhUsersThree, "UsersThreeIcon");
export const WalletIcon = /* @__PURE__ */ officeIcon(PhWallet, "WalletIcon");
export const WarningCircleIcon = /* @__PURE__ */ officeIcon(PhWarningCircle, "WarningCircleIcon");
export const WifiSlashIcon = /* @__PURE__ */ officeIcon(PhWifiSlash, "WifiSlashIcon");
export const XIcon = /* @__PURE__ */ officeIcon(PhX, "XIcon");
