
import {
  useEffect, useMemo, useRef, useState,
  type ReactNode,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent
} from "react";
import {
  LayoutDashboard, Code2, CalendarDays, Cpu, NotebookPen,
  Settings, PanelLeftClose, PanelLeftOpen, Search, Bell,
  Plus, ArrowUpRight, Clock3, FolderKanban, CheckCircle2,
  Zap, X, Check, Trash2, BellRing, Star, Download, Upload,
  RotateCcw, HardDrive, Monitor, Wifi, Database, Palette,
  CircleAlert, ChevronRight, Target, Info, Timer, Hourglass,
  GitBranch, Paperclip, Library, Network, GripVertical, MousePointer2
} from "lucide-react";
import "./App.css";

type PageId = "dashboard" | "development" | "agenda" | "information" | "notes" | "settings";
type DevTab = "projects" | "agenda" | "nodes";
type AppNotification = { id: string; title: string; message: string; date: number; read: boolean };
type ProjectStatus = "En cours" | "Terminé" | "En attente" | "Bloqué";
type Project = { id: string; name: string; description: string; createdAt: number; deadline: string; status?: ProjectStatus };
type AgendaEvent = { id: string; title: string; date: string; time: string; category: "Personnel" | "Travail" | "Développement"; notes: string };
type Note = { id: string; title: string; content: string; updatedAt: number; favorite: boolean };
type AppSettings = {
  theme: "midnight" | "darker" | "blue";
  accent: "blue" | "violet" | "cyan" | "emerald";
  animations: boolean;
  animationSpeed: "normal" | "slow";
  compact: boolean;
  sceneVisible: boolean;
  sceneMotion: "normal" | "slow" | "off";
  panelOpacity: number;
  blur: number;
  radius: number;
  fontScale: number;
  sidebarLabels: boolean;
  highContrast: boolean;
  reducedGlow: boolean;
  pcSync: boolean;
};
type DevTask = { id: string; title: string; date: string; priority: "Faible" | "Normale" | "Haute"; done: boolean };
type NodeKind = "objectif" | "info" | "chronometre" | "temps" | "sous-objectif" | "annexe" | "bibliotheque";
type WorkshopNode = { id: string; kind: NodeKind; label: string; x: number; y: number };
type WorkshopConnection = { id: string; source: string; target: string };
type SyncWritable = {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
};
type SyncFileHandle = {
  name?: string;
  createWritable(): Promise<SyncWritable>;
  queryPermission?: (descriptor?: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode: "readwrite" }) => Promise<PermissionState>;
};

declare global {
  interface Window {
    showSaveFilePicker?: (options: {
      suggestedName?: string;
      types?: { description?: string; accept: Record<string, string[]> }[];
    }) => Promise<SyncFileHandle>;
  }
}

const STORAGE_KEY = "monarque-notifications";
const PROJECTS_KEY = "monarque-projects";
const EVENTS_KEY = "monarque-events";
const NOTES_KEY = "monarque-notes";
const SETTINGS_KEY = "monarque-settings";
const DEV_TASKS_KEY = "monarque-dev-tasks";
const WORKSHOP_NODES_KEY = "monarque-workshop-nodes";
const WORKSHOP_CONNECTIONS_KEY = "monarque-workshop-connections";
const DEFAULT_SETTINGS: AppSettings = {
  theme: "midnight",
  accent: "blue",
  animations: true,
  animationSpeed: "normal",
  compact: false,
  sceneVisible: true,
  sceneMotion: "normal",
  panelOpacity: 92,
  blur: 18,
  radius: 16,
  fontScale: 100,
  sidebarLabels: true,
  highContrast: false,
  reducedGlow: false,
  pcSync: false
};

const navigation: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "development", label: "Développement", icon: Code2 },
  { id: "agenda", label: "Agenda", icon: CalendarDays },
  { id: "information", label: "Informations", icon: Cpu },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "settings", label: "Paramètres", icon: Settings }
];

const pageTitles: Record<PageId, string> = {
  dashboard: "Vue d'ensemble",
  development: "Développement",
  agenda: "Mon agenda",
  information: "Informations système",
  notes: "Mes notes",
  settings: "Paramètres"
};

function readStorage<T,>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function useStoredState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => readStorage(key, fallback));
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent("monarque-data-change", { detail: key }));
  }, [key, value]);
  return [value, setValue] as const;
}

function buildExportPayload() {
  const data: Record<string, unknown> = {};
  [
    STORAGE_KEY,
    PROJECTS_KEY,
    EVENTS_KEY,
    NOTES_KEY,
    SETTINGS_KEY,
    DEV_TASKS_KEY,
    WORKSHOP_NODES_KEY,
    WORKSHOP_CONNECTIONS_KEY
  ].forEach((key) => {
    const value = localStorage.getItem(key);
    if (value) data[key] = JSON.parse(value);
  });
  return { version: 1, exportedAt: new Date().toISOString(), data };
}

function openSyncDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("monarque-pc-sync", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("handles")) {
        request.result.createObjectStore("handles");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Impossible d'ouvrir la base de synchronisation"));
  });
}

async function saveSyncHandle(handle: SyncFileHandle) {
  const database = await openSyncDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction("handles", "readwrite");
    transaction.objectStore("handles").put(handle, "pc-file");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Impossible d'enregistrer le fichier"));
  });
  database.close();
}

async function loadSyncHandle() {
  const database = await openSyncDatabase();
  const handle = await new Promise<SyncFileHandle | undefined>((resolve, reject) => {
    const transaction = database.transaction("handles", "readonly");
    const request = transaction.objectStore("handles").get("pc-file");
    request.onsuccess = () => resolve(request.result as SyncFileHandle | undefined);
    request.onerror = () => reject(request.error ?? new Error("Impossible de lire le fichier"));
  });
  database.close();
  return handle;
}

async function writeSyncFile(handle: SyncFileHandle) {
  if (handle.queryPermission) {
    let permission = await handle.queryPermission({ mode: "readwrite" });
    if (permission !== "granted" && handle.requestPermission) {
      permission = await handle.requestPermission({ mode: "readwrite" });
    }
    if (permission !== "granted") throw new Error("Autorisation d'écriture refusée");
  }

  const writable = await handle.createWritable();
  try {
    await writable.write(new Blob([JSON.stringify(buildExportPayload(), null, 2)], { type: "application/json" }));
  } finally {
    await writable.close();
  }
}

function getProjectStatus(project: Project): ProjectStatus {
  if (project.status) return project.status;
  if (!project.deadline) return "En cours";

  const today = new Date();
  const todayKey = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0")
  ].join("-");

  return project.deadline < todayKey ? "Terminé" : "En cours";
}

function Dashboard({ projects, onCreateNotification, onNavigate }: {
  projects: Project[];
  onCreateNotification: () => void;
  onNavigate: (page: PageId) => void;
}) {
  const [events] = useStoredState<AgendaEvent[]>(EVENTS_KEY, []);
  const [notes] = useStoredState<Note[]>(NOTES_KEY, []);
  const activeProjects = projects.filter((project) => getProjectStatus(project) === "En cours").length;
  const completedProjects = projects.filter((project) => getProjectStatus(project) === "Terminé").length;
  const upcomingEvents = events.filter((event) => event.date >= new Date().toISOString().slice(0, 10));

  return (
    <div className="page-content">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">ESPACE PERSONNEL</span>
          <h2>Bienvenue sur Monarque Studio.</h2>
          <p>Ton espace de travail, entièrement à ta manière.</p>
        </div>
        <button className="primary-button" onClick={onCreateNotification}>
          <Plus size={17} /> Tester une notification
        </button>
      </div>
      <MonarqueScene />
      <div className="stats-grid">
        <StatCard icon={<FolderKanban />} label="Projets actifs" value={String(activeProjects)} detail={`${completedProjects} projet${completedProjects > 1 ? "s" : ""} terminé${completedProjects > 1 ? "s" : ""}`} />
        <StatCard icon={<CheckCircle2 />} label="Projets terminés" value={String(completedProjects)} detail="Selon le statut ou l'échéance" />
        <StatCard icon={<CalendarDays />} label="Événements" value={String(upcomingEvents.length)} detail={upcomingEvents.length ? "À venir dans ton agenda" : "Aucun événement prévu"} />
        <StatCard icon={<NotebookPen />} label="Notes" value={String(notes.length)} detail={`${notes.filter((note) => note.favorite).length} favoris`} />
      </div>
      <div className="dashboard-grid">
        <section className="panel projects-panel">
          <div className="panel-heading">
            <div><span className="eyebrow">ESPACE DE TRAVAIL</span><h3>Projets récents</h3></div>
            <FolderKanban size={19} className="muted-icon" />
          </div>
          {projects.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><FolderKanban size={25} /></div>
              <h4>Aucun projet sur le tableau de bord</h4>
              <p>Crée ton premier projet dans le module Développement.</p>
            </div>
          ) : (
            <div className="dashboard-list">
              {projects.slice(0, 3).map((project) => (
                <button className="dashboard-list-item" key={project.id} onClick={() => onNavigate("development")}>
                  <span className={`status-dot ${getProjectStatus(project).toLowerCase().replace(" ", "-")}`} />
                  <span><strong>{project.name}</strong><small>{getProjectStatus(project)}</small></span>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="panel activity-panel">
          <div className="panel-heading">
            <div><span className="eyebrow">ORGANISATION</span><h3>À venir</h3></div>
            <CalendarDays size={19} className="muted-icon" />
          </div>
          {upcomingEvents.length === 0 ? (
            <div className="empty-state compact">
              <div className="empty-icon"><Clock3 size={24} /></div>
              <h4>Ton agenda est libre</h4>
              <p>Les prochains événements apparaîtront ici.</p>
            </div>
          ) : (
            <div className="dashboard-list">
              {upcomingEvents.slice(0, 3).map((event) => (
                <button className="dashboard-list-item" key={event.id} onClick={() => onNavigate("agenda")}>
                  <span className={`status-dot ${event.category.toLowerCase()}`} />
                  <span><strong>{event.title}</strong><small>{new Date(`${event.date}T12:00:00`).toLocaleDateString("fr-FR")} · {event.time || "Toute la journée"}</small></span>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
      <section className="quick-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">ACCÈS RAPIDE</span><h3>Raccourcis</h3></div>
          <Zap size={19} className="muted-icon" />
        </div>
        <div className="quick-grid">
          <QuickAction icon={<Code2 />} label="Nouveau projet" onClick={() => onNavigate("development")} />
          <QuickAction icon={<CalendarDays />} label="Nouvel événement" onClick={() => onNavigate("agenda")} />
          <QuickAction icon={<NotebookPen />} label="Nouvelle note" onClick={() => onNavigate("notes")} />
        </div>
      </section>
    </div>
  );
}

function MonarqueScene() {
  return (
    <section className="monarque-scene" aria-label="Scène 3D décorative Monarque Studio">
      <div className="scene-copy">
        <span className="eyebrow">ATELIER MONARQUE STUDIO</span>
        <h3>Une interface qui prend forme.</h3>
        <p>Des objets fluides, lumineux et conçus pour donner du relief à ton espace de travail.</p>
      </div>
      <div className="scene-viewport" aria-hidden="true">
        <div className="scene-glow" />
        <div className="orbit-ring orbit-ring-one" />
        <div className="orbit-ring orbit-ring-two" />
        <div className="scene-cube">
          <div className="cube-face cube-front" />
          <div className="cube-face cube-back" />
          <div className="cube-face cube-right" />
          <div className="cube-face cube-left" />
          <div className="cube-face cube-top" />
          <div className="cube-face cube-bottom" />
        </div>
        <div className="scene-sphere"><span /></div>
        <div className="scene-pyramid">
          <div className="pyramid-face pyramid-front" />
          <div className="pyramid-face pyramid-right" />
          <div className="pyramid-face pyramid-left" />
          <div className="pyramid-base" />
        </div>
        <div className="scene-floor" />
      </div>
    </section>
  );
}

function StatCard({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return (
    <div className="stat-card">
      <div className="stat-top"><span className="stat-icon">{icon}</span><ArrowUpRight size={16} className="muted-icon" /></div>
      <span className="stat-label">{label}</span>
      <strong>{value}</strong>
      <span className="stat-detail">{detail}</span>
    </div>
  );
}

function QuickAction({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return <button className="quick-action" onClick={onClick}>{icon}<span>{label}</span><ArrowUpRight size={15} className="quick-arrow" /></button>;
}

function DevelopmentPage({ projects, onAddProject, onUpdateProject, onDeleteProject }: {
  projects: Project[];
  onAddProject: (project: Project) => void;
  onUpdateProject: (project: Project) => void;
  onDeleteProject: (id: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<DevTab>("projects");
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [deadline, setDeadline] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("En cours");

  function submitProject() {
    if (!name.trim()) return;
    onAddProject({
      id: crypto.randomUUID(),
      name: name.trim(),
      description: description.trim(),
      createdAt: Date.now(),
      deadline,
      status
    });
    setName("");
    setDescription("");
    setDeadline("");
    setStatus("En cours");
    setFormOpen(false);
  }

  return (
    <div className="page-content development-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">ESPACE DE CRÉATION</span>
          <h2>Ton espace de développement.</h2>
          <p>Organise tes projets et suis leur progression.</p>
        </div>
        {activeTab === "projects" && (
          <button className="primary-button" onClick={() => setFormOpen(!formOpen)}>
            <Plus size={17} /> Nouveau projet
          </button>
        )}
      </div>

      <div className="dev-tabs">
        <button className={activeTab === "projects" ? "dev-tab active" : "dev-tab"} onClick={() => setActiveTab("projects")}>
          <FolderKanban size={17} /> Projets <span>{projects.length}</span>
        </button>
        <button className={activeTab === "agenda" ? "dev-tab active" : "dev-tab"} onClick={() => setActiveTab("agenda")}>
          <CalendarDays size={17} /> Agenda de développement
        </button>
        <button className={activeTab === "nodes" ? "dev-tab active" : "dev-tab"} onClick={() => setActiveTab("nodes")}>
          <Network size={17} /> Nœuds
        </button>
      </div>

      {activeTab === "projects" && (
        <>
          {formOpen && (
            <section className="panel project-form">
              <div className="panel-heading">
                <div><span className="eyebrow">NOUVEAU PROJET</span><h3>Créer un projet</h3></div>
                <button className="icon-button" onClick={() => setFormOpen(false)} aria-label="Fermer"><X size={18} /></button>
              </div>
              <label className="form-label">Nom du projet *</label>
              <input className="dev-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex : Monarque Studio Messenger" maxLength={70} />
              <label className="form-label">Description</label>
              <textarea className="dev-textarea" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Quel est l'objectif de ce projet ?" rows={3} maxLength={500} />
              <label className="form-label">Date limite (facultative)</label>
              <input className="dev-input" type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
              <label className="form-label">Statut</label>
              <select className="dev-input" value={status} onChange={(event) => setStatus(event.target.value as ProjectStatus)}>
                <option>En cours</option>
                <option>En attente</option>
                <option>Bloqué</option>
                <option>Terminé</option>
              </select>
              <div className="form-actions">
                <button className="secondary-button" onClick={() => setFormOpen(false)}>Annuler</button>
                <button className="primary-button" onClick={submitProject} disabled={!name.trim()}><Plus size={16} /> Créer le projet</button>
              </div>
            </section>
          )}

          {projects.length === 0 ? (
            <section className="panel dev-empty">
              <div className="empty-icon large"><FolderKanban size={29} /></div>
              <span className="eyebrow">ESPACE PROJETS</span>
              <h3>Aucun projet pour le moment</h3>
              <p>Crée ton premier projet pour commencer à construire ton espace de travail.</p>
              {!formOpen && <button className="secondary-button" onClick={() => setFormOpen(true)}><Plus size={16} /> Créer mon premier projet</button>}
            </section>
          ) : (
            <div className="project-grid">
              {projects.map((project) => (
                <article className="panel project-card" key={project.id}>
                  <div className="project-card-top">
                    <div className="project-icon"><Code2 size={20} /></div>
                    <span className={`project-status status-${getProjectStatus(project).toLowerCase().replace(" ", "-")}`}>
                      <span /> {getProjectStatus(project)}
                    </span>
                  </div>
                  <h3>{project.name}</h3>
                  <p>{project.description || "Aucune description renseignée."}</p>
                  <div className="project-card-footer">
                    <span><Clock3 size={13} /> Créé le {new Date(project.createdAt).toLocaleDateString("fr-FR")}</span>
                    {project.deadline && <span><CalendarDays size={13} /> Échéance : {new Date(`${project.deadline}T12:00:00`).toLocaleDateString("fr-FR")}</span>}
                  </div>
                  <label className="form-label">Changer le statut</label>
                  <select className="dev-input status-select" value={getProjectStatus(project)} onChange={(event) => onUpdateProject({ ...project, status: event.target.value as ProjectStatus })}>
                    <option>En cours</option>
                    <option>En attente</option>
                    <option>Bloqué</option>
                    <option>Terminé</option>
                  </select>
                  <div className="card-actions">
                    <button className="project-open-button" onClick={() => onUpdateProject({ ...project, status: "Terminé" })}><Check size={15} /> Marquer terminé</button>
                    <button className="icon-button danger" onClick={() => {
                      if (window.confirm(`Supprimer le projet "${project.name}" ?`)) onDeleteProject(project.id);
                    }} aria-label="Supprimer le projet"><Trash2 size={16} /></button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {activeTab === "agenda" && <DevAgendaPage />}
      {activeTab === "nodes" && <NodeWorkshop />}
    </div>
  );
}

const NODE_PALETTE: { kind: NodeKind; label: string; description: string; icon: typeof Target }[] = [
  { kind: "objectif", label: "Objectif", description: "Définir une étape", icon: Target },
  { kind: "info", label: "Info", description: "Ajouter une information", icon: Info },
  { kind: "chronometre", label: "Chronomètre", description: "Mesurer une durée", icon: Timer },
  { kind: "temps", label: "Temps", description: "Planifier un délai", icon: Hourglass },
  { kind: "sous-objectif", label: "Sous-objectif", description: "Découper un objectif", icon: GitBranch },
  { kind: "annexe", label: "Annexe", description: "Joindre une ressource", icon: Paperclip },
  { kind: "bibliotheque", label: "Bibliothèque", description: "Réutiliser un modèle", icon: Library }
];

function NodeWorkshop() {
  const [nodes, setNodes] = useStoredState<WorkshopNode[]>(WORKSHOP_NODES_KEY, []);
  const [connections, setConnections] = useStoredState<WorkshopConnection[]>(WORKSHOP_CONNECTIONS_KEY, []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingSource, setPendingSource] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const selectedNode = nodes.find((node) => node.id === selectedId) ?? null;

  function addNode(kind: NodeKind, position?: { x: number; y: number }) {
    const item = NODE_PALETTE.find((entry) => entry.kind === kind);
    if (!item) return;
    const canvas = canvasRef.current;
    const offset = nodes.length * 18;
    const nextNode: WorkshopNode = {
      id: crypto.randomUUID(),
      kind,
      label: item.label,
      x: position?.x ?? Math.max(24, (canvas?.clientWidth ?? 650) / 2 - 82 + offset),
      y: position?.y ?? Math.max(24, (canvas?.clientHeight ?? 460) / 2 - 42 + offset)
    };
    setNodes((current) => [...current, nextNode]);
    setSelectedId(nextNode.id);
  }

  function handleDrop(event: ReactDragEvent<HTMLDivElement>) {
    event.preventDefault();
    const kind = event.dataTransfer.getData("application/x-monarque-node") as NodeKind;
    if (!NODE_PALETTE.some((item) => item.kind === kind)) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    addNode(kind, {
      x: Math.max(10, event.clientX - rect.left - 82),
      y: Math.max(10, event.clientY - rect.top - 42)
    });
  }

  function beginNodeDrag(event: ReactPointerEvent<HTMLDivElement>, node: WorkshopNode) {
    if ((event.target as HTMLElement).closest(".node-port")) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedId(node.id);
    setDragState({
      id: node.id,
      offsetX: event.clientX - rect.left - node.x,
      offsetY: event.clientY - rect.top - node.y
    });
  }

  function moveNode(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragState || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(8, Math.min(rect.width - 172, event.clientX - rect.left - dragState.offsetX));
    const y = Math.max(8, Math.min(rect.height - 94, event.clientY - rect.top - dragState.offsetY));
    setNodes((current) => current.map((node) => node.id === dragState.id ? { ...node, x, y } : node));
  }

  function connectTo(targetId: string) {
    if (!pendingSource || pendingSource === targetId) {
      setPendingSource(null);
      return;
    }
    setConnections((current) => {
      if (current.some((connection) => connection.source === pendingSource && connection.target === targetId)) return current;
      return [...current, { id: crypto.randomUUID(), source: pendingSource, target: targetId }];
    });
    setPendingSource(null);
  }

  function updateSelectedLabel(label: string) {
    if (!selectedNode) return;
    setNodes((current) => current.map((node) => node.id === selectedNode.id ? { ...node, label } : node));
  }

  function deleteSelected() {
    if (!selectedNode) return;
    setNodes((current) => current.filter((node) => node.id !== selectedNode.id));
    setConnections((current) => current.filter((connection) => connection.source !== selectedNode.id && connection.target !== selectedNode.id));
    setSelectedId(null);
  }

  function clearWorkshop() {
    if (!window.confirm("Effacer tous les nœuds et connexions de l'atelier ?")) return;
    setNodes([]);
    setConnections([]);
    setSelectedId(null);
    setPendingSource(null);
  }

  return (
    <section className="node-workshop">
      <div className="workshop-heading">
        <div><span className="eyebrow">ENVIRONNEMENT VISUEL</span><h3>Atelier du Monarque Studio</h3><p>Glisse un nœud dans l’espace ou clique sur un élément pour l’ajouter.</p></div>
        <button className="secondary-button" onClick={clearWorkshop} disabled={!nodes.length && !connections.length}><Trash2 size={15} /> Vider l’atelier</button>
      </div>
      <div className="workshop-layout">
        <div
          className="node-canvas"
          ref={canvasRef}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
          onPointerMove={moveNode}
          onPointerUp={() => setDragState(null)}
          onPointerCancel={() => setDragState(null)}
        >
          <div className="canvas-grid" />
          <div className="canvas-tip"><MousePointer2 size={14} /> Clique une sortie puis une entrée pour relier deux nœuds.</div>
          <svg className="connection-layer" aria-hidden="true">
            {connections.map((connection) => {
              const source = nodes.find((node) => node.id === connection.source);
              const target = nodes.find((node) => node.id === connection.target);
              if (!source || !target) return null;
              const startX = source.x + 164;
              const startY = source.y + 43;
              const endX = target.x;
              const endY = target.y + 43;
              const bend = Math.max(55, Math.abs(endX - startX) * .45);
              return (
                <g key={connection.id}>
                  <path
                    className="connection-hit"
                    d={`M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`}
                    onClick={() => setConnections((current) => current.filter((item) => item.id !== connection.id))}
                  />
                  <path
                    className="connection-line"
                    d={`M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`}
                  />
                </g>
              );
            })}
          </svg>
          {nodes.map((node) => {
            const paletteItem = NODE_PALETTE.find((item) => item.kind === node.kind)!;
            const Icon = paletteItem.icon;
            return (
              <div
                className={`workshop-node ${selectedId === node.id ? "selected" : ""} ${pendingSource === node.id ? "source" : ""}`}
                style={{ left: node.x, top: node.y }}
                key={node.id}
                onPointerDown={(event) => beginNodeDrag(event, node)}
              >
                <button
                  className="node-port input-port"
                  aria-label={`Entrée ${node.label}`}
                  onClick={(event) => { event.stopPropagation(); connectTo(node.id); }}
                />
                <div className="node-grip"><GripVertical size={15} /></div>
                <span className={`node-icon node-${node.kind}`}><Icon size={18} /></span>
                <div className="node-copy"><strong>{node.label}</strong><small>{paletteItem.description}</small></div>
                <button
                  className="node-port output-port"
                  aria-label={`Sortie ${node.label}`}
                  onClick={(event) => { event.stopPropagation(); setPendingSource(node.id); }}
                />
              </div>
            );
          })}
          {nodes.length === 0 && (
            <div className="canvas-empty"><Network size={34} /><strong>Ton atelier est vide</strong><span>Ajoute ton premier nœud depuis la barre de droite.</span></div>
          )}
        </div>

        <aside className="workshop-sidebar">
          <div className="sidebar-section">
            <span className="eyebrow">BARRE DE NŒUDS</span>
            <h4>Bibliothèque</h4>
            <div className="node-palette">
              {NODE_PALETTE.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    className="palette-item"
                    draggable
                    key={item.kind}
                    onDragStart={(event) => {
                      event.dataTransfer.setData("application/x-monarque-node", item.kind);
                      event.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => addNode(item.kind)}
                  >
                    <span className={`node-icon node-${item.kind}`}><Icon size={18} /></span>
                    <span><strong>{item.label}</strong><small>{item.description}</small></span>
                    <Plus size={15} />
                  </button>
                );
              })}
            </div>
          </div>
          <div className="sidebar-section inspector">
            <span className="eyebrow">INSPECTEUR</span>
            <h4>Propriétés</h4>
            {selectedNode ? (
              <>
                <label className="form-label">Nom du nœud</label>
                <input className="dev-input" value={selectedNode.label} onChange={(event) => updateSelectedLabel(event.target.value)} />
                <div className="inspector-meta"><span>Type</span><strong>{NODE_PALETTE.find((item) => item.kind === selectedNode.kind)?.label}</strong></div>
                <button className="danger-button" onClick={deleteSelected}><Trash2 size={15} /> Supprimer le nœud</button>
              </>
            ) : (
              <p>Sélectionne un nœud pour modifier ses propriétés.</p>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

function DevAgendaPage() {
  const [tasks, setTasks] = useStoredState<DevTask[]>(DEV_TASKS_KEY, []);
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [priority, setPriority] = useState<DevTask["priority"]>("Normale");

  function submitTask() {
    if (!title.trim()) return;
    setTasks((current) => [{ id: crypto.randomUUID(), title: title.trim(), date, priority, done: false }, ...current]);
    setTitle("");
    setDate("");
    setPriority("Normale");
    setFormOpen(false);
  }

  return (
    <section className="module-section">
      <div className="section-toolbar">
        <div><span className="eyebrow">PLANIFICATION TECHNIQUE</span><h3>Agenda de développement</h3></div>
        <button className="primary-button" onClick={() => setFormOpen(!formOpen)}><Plus size={16} /> Nouvelle tâche</button>
      </div>
      {formOpen && (
        <section className="panel project-form">
          <label className="form-label">Titre de la tâche *</label>
          <input className="dev-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex : Préparer la version mobile" />
          <div className="form-row">
            <div><label className="form-label">Échéance</label><input className="dev-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div>
            <div><label className="form-label">Priorité</label><select className="dev-input" value={priority} onChange={(event) => setPriority(event.target.value as DevTask["priority"])}><option>Faible</option><option>Normale</option><option>Haute</option></select></div>
          </div>
          <div className="form-actions"><button className="secondary-button" onClick={() => setFormOpen(false)}>Annuler</button><button className="primary-button" onClick={submitTask} disabled={!title.trim()}><Plus size={15} /> Ajouter</button></div>
        </section>
      )}
      <div className="task-list">
        {tasks.length === 0 ? (
          <div className="panel dev-empty"><div className="empty-icon large"><CalendarDays size={28} /></div><h3>Aucune tâche technique</h3><p>Ajoute une échéance pour organiser ton travail de développement.</p></div>
        ) : tasks.map((task) => (
          <article className={`panel task-row ${task.done ? "done" : ""}`} key={task.id}>
            <button className="task-check" onClick={() => setTasks((current) => current.map((item) => item.id === task.id ? { ...item, done: !item.done } : item))} aria-label={task.done ? "Rouvrir" : "Terminer"}>
              {task.done ? <Check size={17} /> : <span />}
            </button>
            <div className="task-copy"><strong>{task.title}</strong><small>{task.date ? new Date(`${task.date}T12:00:00`).toLocaleDateString("fr-FR") : "Sans échéance"} · Priorité {task.priority}</small></div>
            <span className={`priority-pill priority-${task.priority.toLowerCase()}`}>{task.priority}</span>
            <button className="icon-button danger" onClick={() => setTasks((current) => current.filter((item) => item.id !== task.id))} aria-label="Supprimer"><Trash2 size={15} /></button>
          </article>
        ))}
      </div>
    </section>
  );
}

function AgendaPage() {
  const [events, setEvents] = useStoredState<AgendaEvent[]>(EVENTS_KEY, []);
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [category, setCategory] = useState<AgendaEvent["category"]>("Personnel");
  const [notes, setNotes] = useState("");

  function submitEvent() {
    if (!title.trim() || !date) return;
    setEvents((current) => [{ id: crypto.randomUUID(), title: title.trim(), date, time, category, notes: notes.trim() }, ...current]);
    setTitle("");
    setDate("");
    setTime("");
    setCategory("Personnel");
    setNotes("");
    setFormOpen(false);
  }

  const today = new Date().toISOString().slice(0, 10);
  const sortedEvents = [...events].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));

  return (
    <div className="page-content">
      <div className="welcome-row"><div><span className="eyebrow">ORGANISATION</span><h2>Mon agenda.</h2><p>Planifie tes journées, événements et échéances.</p></div><button className="primary-button" onClick={() => setFormOpen(!formOpen)}><Plus size={16} /> Nouvel événement</button></div>
      {formOpen && (
        <section className="panel project-form">
          <div className="panel-heading"><div><span className="eyebrow">NOUVEL ÉVÉNEMENT</span><h3>Ajouter au calendrier</h3></div><button className="icon-button" onClick={() => setFormOpen(false)} aria-label="Fermer"><X size={17} /></button></div>
          <label className="form-label">Titre *</label><input className="dev-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex : Réunion projet" />
          <div className="form-row"><div><label className="form-label">Date *</label><input className="dev-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div><div><label className="form-label">Heure</label><input className="dev-input" type="time" value={time} onChange={(event) => setTime(event.target.value)} /></div></div>
          <label className="form-label">Catégorie</label><select className="dev-input" value={category} onChange={(event) => setCategory(event.target.value as AgendaEvent["category"])}><option>Personnel</option><option>Travail</option><option>Développement</option></select>
          <label className="form-label">Notes</label><textarea className="dev-textarea" value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="Informations utiles..." />
          <div className="form-actions"><button className="secondary-button" onClick={() => setFormOpen(false)}>Annuler</button><button className="primary-button" onClick={submitEvent} disabled={!title.trim() || !date}><Plus size={15} /> Ajouter</button></div>
        </section>
      )}
      <div className="event-list">
        {sortedEvents.length === 0 ? (
          <section className="panel dev-empty"><div className="empty-icon large"><CalendarDays size={28} /></div><h3>Agenda vide</h3><p>Ajoute ton premier événement pour commencer à planifier.</p></section>
        ) : sortedEvents.map((event) => {
          const status = event.date < today ? "Passé" : event.date === today ? "Aujourd'hui" : "À venir";
          return (
            <article className="panel event-card" key={event.id}>
              <div className={`event-date event-${status === "Aujourd'hui" ? "aujourdhui" : status.toLowerCase().replace(" ", "-")}`}><strong>{new Date(`${event.date}T12:00:00`).getDate()}</strong><span>{new Date(`${event.date}T12:00:00`).toLocaleDateString("fr-FR", { month: "short" })}</span></div>
              <div className="event-copy"><div className="event-heading"><h3>{event.title}</h3><span className={`status-pill status-${status === "Aujourd'hui" ? "aujourdhui" : status.toLowerCase().replace(" ", "-")}`}>{status}</span></div><p>{event.time || "Toute la journée"} · {event.category}</p>{event.notes && <small>{event.notes}</small>}</div>
              <button className="icon-button danger" onClick={() => setEvents((current) => current.filter((item) => item.id !== event.id))} aria-label="Supprimer"><Trash2 size={16} /></button>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function InformationPage() {
  const [info, setInfo] = useState({ platform: "", browser: "", cores: "", memory: "", screen: "", online: true, storage: "" });

  function refreshInfo() {
    const nav = navigator as Navigator & { deviceMemory?: number };
    navigator.storage?.estimate().then((estimate) => {
      const quota = estimate.quota ? `${Math.round(estimate.quota / 1024 / 1024 / 1024)} Go` : "Non disponible";
      setInfo({
        platform: navigator.platform || "Non disponible",
        browser: navigator.userAgent,
        cores: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} cœurs logiques` : "Non disponible",
        memory: nav.deviceMemory ? `${nav.deviceMemory} Go (estimé par le navigateur)` : "Non disponible",
        screen: `${screen.width} × ${screen.height} px`,
        online: navigator.onLine,
        storage: quota
      });
    }).catch(() => {
      setInfo({
        platform: navigator.platform || "Non disponible",
        browser: navigator.userAgent,
        cores: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} cœurs logiques` : "Non disponible",
        memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ? `${(navigator as Navigator & { deviceMemory?: number }).deviceMemory} Go (estimé par le navigateur)` : "Non disponible",
        screen: `${screen.width} × ${screen.height} px`,
        online: navigator.onLine,
        storage: "Non disponible"
      });
    });
  }

  useEffect(() => { refreshInfo(); }, []);

  const cards = [
    { icon: <Monitor />, label: "Plateforme", value: info.platform },
    { icon: <Cpu />, label: "Processeur logique", value: info.cores },
    { icon: <Database />, label: "Mémoire rapportée", value: info.memory },
    { icon: <HardDrive />, label: "Quota de stockage", value: info.storage },
    { icon: <Wifi />, label: "Connexion", value: info.online ? "En ligne" : "Hors ligne" },
    { icon: <Monitor />, label: "Écran", value: info.screen }
  ];

  return (
    <div className="page-content"><div className="welcome-row"><div><span className="eyebrow">DONNÉES ACCESSIBLES</span><h2>Informations système.</h2><p>Uniquement les données que ton navigateur autorise à consulter.</p></div><button className="secondary-button" onClick={refreshInfo}><RotateCcw size={15} /> Actualiser</button></div>
      <section className="panel privacy-note"><CircleAlert size={20} /><div><strong>Pas de valeurs inventées</strong><p>Les températures, VRAM et informations matérielles avancées ne sont pas accessibles depuis une PWA web sans agent local.</p></div></section>
      <div className="info-grid">{cards.map((card) => <article className="panel info-card" key={card.label}><span className="stat-icon">{card.icon}</span><div><span>{card.label}</span><strong>{card.value || "Chargement..."}</strong></div></article>)}</div>
      <section className="panel browser-card"><span className="eyebrow">NAVIGATEUR</span><p>{info.browser || "Chargement..."}</p></section>
    </div>
  );
}

function NotesPage() {
  const [notes, setNotes] = useStoredState<Note[]>(NOTES_KEY, []);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  function submitNote() {
    if (!title.trim()) return;
    setNotes((current) => [{ id: crypto.randomUUID(), title: title.trim(), content: content.trim(), updatedAt: Date.now(), favorite: false }, ...current]);
    setTitle("");
    setContent("");
    setFormOpen(false);
  }

  const filtered = notes.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="page-content"><div className="welcome-row"><div><span className="eyebrow">CARNET LOCAL</span><h2>Mes notes.</h2><p>Écris, recherche et garde tes idées sur cet appareil.</p></div><button className="primary-button" onClick={() => setFormOpen(!formOpen)}><Plus size={16} /> Nouvelle note</button></div>
      <div className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une note..." /></div>
      {formOpen && <section className="panel project-form"><label className="form-label">Titre *</label><input className="dev-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Titre de la note" /><label className="form-label">Contenu</label><textarea className="dev-textarea" value={content} onChange={(event) => setContent(event.target.value)} rows={7} placeholder="Écris tes idées..." /><div className="form-actions"><button className="secondary-button" onClick={() => setFormOpen(false)}>Annuler</button><button className="primary-button" onClick={submitNote} disabled={!title.trim()}><Check size={15} /> Enregistrer</button></div></section>}
      <div className="notes-grid">{filtered.length === 0 ? <section className="panel dev-empty"><div className="empty-icon large"><NotebookPen size={28} /></div><h3>{search ? "Aucun résultat" : "Aucune note"}</h3><p>{search ? "Essaie avec un autre terme." : "Crée ta première note pour commencer."}</p></section> : filtered.map((note) => (
        <article className="panel note-card" key={note.id}><div className="note-top"><button className={`favorite-button ${note.favorite ? "active" : ""}`} onClick={() => setNotes((current) => current.map((item) => item.id === note.id ? { ...item, favorite: !item.favorite } : item))} aria-label="Favori"><Star size={17} /></button><button className="icon-button danger" onClick={() => setNotes((current) => current.filter((item) => item.id !== note.id))} aria-label="Supprimer"><Trash2 size={15} /></button></div><h3>{note.title}</h3><p>{note.content || "Note sans contenu."}</p><small>Modifiée le {new Date(note.updatedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</small></article>
      ))}</div>
    </div>
  );
}

function SettingsPage() {
  const [storedSettings, setStoredSettings] = useStoredState<Partial<AppSettings>>(SETTINGS_KEY, {});
  const settings = useMemo<AppSettings>(() => ({ ...DEFAULT_SETTINGS, ...storedSettings }), [storedSettings]);
  const [syncHandle, setSyncHandle] = useState<SyncFileHandle | null>(null);
  const [syncStatus, setSyncStatus] = useState("Aucun fichier PC choisi");
  const setSettings = (next: AppSettings) => {
    setStoredSettings(next);
    window.dispatchEvent(new CustomEvent("monarque-settings-change", { detail: next }));
  };

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.accent = settings.accent;
    document.documentElement.dataset.sceneMotion = settings.sceneMotion;
    document.documentElement.dataset.animationSpeed = settings.animationSpeed;
    document.documentElement.classList.toggle("reduce-motion", !settings.animations);
    document.documentElement.classList.toggle("compact-mode", settings.compact);
    document.documentElement.classList.toggle("scene-hidden", !settings.sceneVisible);
    document.documentElement.classList.toggle("hide-sidebar-labels", !settings.sidebarLabels);
    document.documentElement.classList.toggle("high-contrast", settings.highContrast);
    document.documentElement.classList.toggle("reduced-glow", settings.reducedGlow);
    document.documentElement.style.setProperty("--panel-alpha", String(settings.panelOpacity / 100));
    document.documentElement.style.setProperty("--interface-blur", `${settings.blur}px`);
    document.documentElement.style.setProperty("--interface-radius", `${settings.radius}px`);
    document.documentElement.style.setProperty("--font-scale", String(settings.fontScale / 100));
  }, [settings]);

  useEffect(() => {
    void loadSyncHandle().then((handle) => {
      setSyncHandle(handle ?? null);
      setSyncStatus(handle ? `Fichier PC connecté : ${handle.name ?? "monarque-sync.json"}` : "Aucun fichier PC choisi");
    }).catch((error: unknown) => {
      console.error("Impossible de restaurer le fichier de synchronisation PC.", error);
      setSyncStatus("Impossible de restaurer le fichier PC");
    });

    function handleSyncError(event: Event) {
      setSyncStatus((event as CustomEvent<string>).detail);
    }
    window.addEventListener("monarque-sync-error", handleSyncError);
    return () => window.removeEventListener("monarque-sync-error", handleSyncError);
  }, []);

  function exportData() {
    const blob = new Blob([JSON.stringify(buildExportPayload(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `monarque-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importData(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as { data?: Record<string, unknown> };
      if (!parsed.data || typeof parsed.data !== "object") throw new Error("Format invalide");
      Object.entries(parsed.data).forEach(([key, value]) => {
        if ([STORAGE_KEY, PROJECTS_KEY, EVENTS_KEY, NOTES_KEY, SETTINGS_KEY, DEV_TASKS_KEY, WORKSHOP_NODES_KEY, WORKSHOP_CONNECTIONS_KEY].includes(key)) localStorage.setItem(key, JSON.stringify(value));
      });
      window.location.reload();
    } catch {
      window.alert("Impossible d'importer ce fichier. Vérifie qu'il s'agit d'un export Monarque Studio.");
    }
  }

  function clearData() {
    if (!window.confirm("Cette action supprimera toutes les données locales Monarque Studio. Continuer ?")) return;
    [STORAGE_KEY, PROJECTS_KEY, EVENTS_KEY, NOTES_KEY, SETTINGS_KEY, DEV_TASKS_KEY, WORKSHOP_NODES_KEY, WORKSHOP_CONNECTIONS_KEY].forEach((key) => localStorage.removeItem(key));
    window.location.reload();
  }

  async function choosePcSyncFile() {
    if (!window.showSaveFilePicker) {
      setSyncStatus("Synchronisation PC indisponible dans ce navigateur");
      return;
    }
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: "monarque-studio-sync.json",
        types: [{
          description: "Sauvegarde Monarque Studio",
          accept: { "application/json": [".json"] }
        }]
      });
      await saveSyncHandle(handle);
      setSyncHandle(handle);
      window.dispatchEvent(new CustomEvent("monarque-sync-handle-change", { detail: handle }));
      await writeSyncFile(handle);
      setSyncStatus(`Fichier PC connecté : ${handle.name ?? "monarque-studio-sync.json"}`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Sélection du fichier PC annulée";
      setSyncStatus(message);
      console.error("Impossible de choisir le fichier de synchronisation PC.", error);
    }
  }

  async function syncNow() {
    try {
      const handle = syncHandle ?? await loadSyncHandle();
      if (!handle) {
        await choosePcSyncFile();
        return;
      }
      await writeSyncFile(handle);
      setSyncHandle(handle);
      setSyncStatus(`Synchronisé sur ce PC : ${handle.name ?? "monarque-studio-sync.json"}`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Synchronisation PC impossible";
      setSyncStatus(message);
      console.error("Synchronisation PC impossible.", error);
    }
  }

  return (
    <div className="page-content"><div className="welcome-row"><div><span className="eyebrow">PERSONNALISATION</span><h2>Paramètres.</h2><p>Configure l'apparence et protège tes données locales.</p></div></div>
      <section className="panel settings-section"><div className="panel-heading"><div><span className="eyebrow">APPARENCE</span><h3>Thème et confort</h3></div><Palette size={20} className="muted-icon" /></div>
        <label className="form-label">Thème sombre</label><select className="dev-input" value={settings.theme} onChange={(event) => setSettings({ ...settings, theme: event.target.value as AppSettings["theme"] })}><option value="midnight">Minuit profond</option><option value="darker">Noir charbon</option><option value="blue">Bleu nuit</option></select>
        <label className="form-label">Couleur principale</label><select className="dev-input" value={settings.accent} onChange={(event) => setSettings({ ...settings, accent: event.target.value as AppSettings["accent"] })}><option value="blue">Bleu électrique</option><option value="violet">Violet cosmique</option><option value="cyan">Cyan glacé</option><option value="emerald">Émeraude</option></select>
        <label className="toggle-row"><span><strong>Animations</strong><small>Effets visuels et transitions</small></span><input type="checkbox" checked={settings.animations} onChange={(event) => setSettings({ ...settings, animations: event.target.checked })} /></label>
        <label className="form-label">Vitesse des animations</label><select className="dev-input" value={settings.animationSpeed} onChange={(event) => setSettings({ ...settings, animationSpeed: event.target.value as AppSettings["animationSpeed"] })}><option value="normal">Normale</option><option value="slow">Lente et calme</option></select>
        <label className="toggle-row"><span><strong>Mode compact</strong><small>Réduit les espacements de l'interface</small></span><input type="checkbox" checked={settings.compact} onChange={(event) => setSettings({ ...settings, compact: event.target.checked })} /></label>
        <label className="toggle-row"><span><strong>Afficher la scène 3D</strong><small>Objet décoratif sur le Dashboard</small></span><input type="checkbox" checked={settings.sceneVisible} onChange={(event) => setSettings({ ...settings, sceneVisible: event.target.checked })} /></label>
        <label className="form-label">Mouvement de la scène</label><select className="dev-input" value={settings.sceneMotion} onChange={(event) => setSettings({ ...settings, sceneMotion: event.target.value as AppSettings["sceneMotion"] })}><option value="normal">Dynamique</option><option value="slow">Flottant lentement</option><option value="off">Statique</option></select>
        <label className="toggle-row"><span><strong>Labels de la barre latérale</strong><small>Afficher les noms des onglets</small></span><input type="checkbox" checked={settings.sidebarLabels} onChange={(event) => setSettings({ ...settings, sidebarLabels: event.target.checked })} /></label>
        <label className="toggle-row"><span><strong>Contraste élevé</strong><small>Renforce les textes et les bordures</small></span><input type="checkbox" checked={settings.highContrast} onChange={(event) => setSettings({ ...settings, highContrast: event.target.checked })} /></label>
        <label className="toggle-row"><span><strong>Réduire les halos</strong><small>Diminue les lumières et les ombres</small></span><input type="checkbox" checked={settings.reducedGlow} onChange={(event) => setSettings({ ...settings, reducedGlow: event.target.checked })} /></label>
      </section>
      <section className="panel settings-section"><div className="panel-heading"><div><span className="eyebrow">MISE EN PAGE</span><h3>Échelle et matière</h3></div><Settings size={20} className="muted-icon" /></div>
        <label className="range-row"><span><strong>Opacité des panneaux</strong><small>{settings.panelOpacity}%</small></span><input type="range" min="70" max="100" value={settings.panelOpacity} onChange={(event) => setSettings({ ...settings, panelOpacity: Number(event.target.value) })} /></label>
        <label className="range-row"><span><strong>Flou du verre</strong><small>{settings.blur}px</small></span><input type="range" min="0" max="32" value={settings.blur} onChange={(event) => setSettings({ ...settings, blur: Number(event.target.value) })} /></label>
        <label className="range-row"><span><strong>Arrondi des cartes</strong><small>{settings.radius}px</small></span><input type="range" min="8" max="28" value={settings.radius} onChange={(event) => setSettings({ ...settings, radius: Number(event.target.value) })} /></label>
        <label className="range-row"><span><strong>Taille de la police</strong><small>{settings.fontScale}%</small></span><input type="range" min="90" max="115" value={settings.fontScale} onChange={(event) => setSettings({ ...settings, fontScale: Number(event.target.value) })} /></label>
      </section>
      <section className="panel settings-section"><div className="panel-heading"><div><span className="eyebrow">DONNÉES LOCALES</span><h3>Sauvegarde et restauration</h3></div><Database size={20} className="muted-icon" /></div><p className="settings-copy">Les données restent uniquement dans ce navigateur. Un export permet de les restaurer sur cet appareil ou un autre.</p><div className="settings-actions"><button className="secondary-button" onClick={exportData}><Download size={16} /> Exporter JSON</button><label className="secondary-button import-button"><Upload size={16} /> Importer JSON<input type="file" accept=".json,application/json" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importData(file); event.target.value = ""; }} /></label></div></section>
      <section className="panel settings-section"><div className="panel-heading"><div><span className="eyebrow">SYNCHRONISATION PC</span><h3>Synchroniser vers ce PC</h3></div><HardDrive size={20} className="muted-icon" /></div><p className="settings-copy">Choisis un fichier JSON sur ce PC. Monarque Studio pourra alors y écrire la dernière copie de toutes les données locales. Cette fonction utilise les API de Chrome ou Edge sur Windows.</p><div className="sync-status"><span className={syncHandle ? "sync-ready" : ""} /><strong>{syncStatus}</strong></div><label className="toggle-row"><span><strong>Synchronisation automatique</strong><small>Met à jour le fichier PC après chaque modification</small></span><input type="checkbox" checked={settings.pcSync} onChange={(event) => setSettings({ ...settings, pcSync: event.target.checked })} /></label><div className="settings-actions"><button className="secondary-button" onClick={() => void choosePcSyncFile()}><HardDrive size={16} /> Choisir un fichier PC</button><button className="primary-button" onClick={() => void syncNow()}><RotateCcw size={16} /> Synchroniser maintenant</button></div></section>
      <section className="panel danger-section"><div><span className="eyebrow">ZONE DE RESET</span><h3>Supprimer les données locales</h3><p>Cette action est définitive et efface projets, événements, notes, tâches et paramètres.</p></div><button className="danger-button" onClick={clearData}><RotateCcw size={16} /> Réinitialiser</button></section>
    </div>
  );
}

function NotificationPanel({ notifications, onRead, onReadAll, onDelete, onClose, onPermission }: {
  notifications: AppNotification[];
  onRead: (id: string) => void;
  onReadAll: () => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  onPermission: () => void;
}) {
  const unread = notifications.filter((item) => !item.read).length;
  return (
    <section className="notification-panel">
      <div className="notification-header">
        <div><span className="eyebrow">CENTRE DE NOTIFICATIONS</span><h3>Notifications {unread > 0 && <span className="notification-count">{unread}</span>}</h3></div>
        <button className="icon-button" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
      </div>
      <button className="notification-permission" onClick={onPermission}><BellRing size={16} /> Activer les notifications du navigateur</button>
      {notifications.length > 0 && <div className="notification-tools"><button onClick={onReadAll}>Tout marquer comme lu</button></div>}
      <div className="notification-list">
        {notifications.length === 0 ? (
          <div className="notification-empty"><Bell size={25} /><strong>Tout est calme.</strong><span>Les notifications apparaîtront ici.</span></div>
        ) : notifications.map((item) => (
          <article className={`notification-item ${item.read ? "read" : ""}`} key={item.id}>
            <span className="notification-dot" />
            <div className="notification-content">
              <strong>{item.title}</strong><p>{item.message}</p>
              <time>{new Date(item.date).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</time>
            </div>
            <div className="notification-actions">
              {!item.read && <button className="icon-button small" onClick={() => onRead(item.id)} aria-label="Marquer comme lu"><Check size={15} /></button>}
              <button className="icon-button small danger" onClick={() => onDelete(item.id)} aria-label="Supprimer"><Trash2 size={15} /></button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function App() {
  const [activePage, setActivePage] = useState<PageId>("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);

  const [notifications, setNotifications] = useState<AppNotification[]>(() => readStorage(STORAGE_KEY, []));
  const [projects, setProjects] = useState<Project[]>(() => readStorage(PROJECTS_KEY, []));
  const [appSettings, setAppSettings] = useState<Partial<AppSettings>>(() => readStorage(SETTINGS_KEY, {}));
  const [syncHandle, setSyncHandle] = useState<SyncFileHandle | null>(null);

  const unreadCount = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notifications));
    window.dispatchEvent(new CustomEvent("monarque-data-change", { detail: STORAGE_KEY }));
  }, [notifications]);

  useEffect(() => {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
    window.dispatchEvent(new CustomEvent("monarque-data-change", { detail: PROJECTS_KEY }));
  }, [projects]);

  useEffect(() => {
    void loadSyncHandle().then((handle) => setSyncHandle(handle ?? null)).catch((error: unknown) => {
      console.error("Impossible de restaurer le fichier de synchronisation PC.", error);
    });
  }, []);

  useEffect(() => {
    function handleSettingsChange(event: Event) {
      setAppSettings((event as CustomEvent<Partial<AppSettings>>).detail);
    }
    function handleSyncHandleChange(event: Event) {
      setSyncHandle((event as CustomEvent<SyncFileHandle>).detail);
    }
    window.addEventListener("monarque-settings-change", handleSettingsChange);
    window.addEventListener("monarque-sync-handle-change", handleSyncHandleChange);
    return () => {
      window.removeEventListener("monarque-settings-change", handleSettingsChange);
      window.removeEventListener("monarque-sync-handle-change", handleSyncHandleChange);
    };
  }, []);

  useEffect(() => {
    if (!appSettings.pcSync || !syncHandle) return;
    const activeHandle = syncHandle;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void writeSyncFile(activeHandle).catch((error: unknown) => {
        if (cancelled) return;
        console.error("Synchronisation PC impossible.", error);
        window.dispatchEvent(new CustomEvent("monarque-sync-error", {
          detail: error instanceof Error ? error.message : "Synchronisation PC impossible"
        }));
      });
    }, 500);
    function handleDataChange() {
      window.clearTimeout(timer);
      void writeSyncFile(activeHandle).catch((error: unknown) => {
        console.error("Synchronisation PC impossible.", error);
        window.dispatchEvent(new CustomEvent("monarque-sync-error", {
          detail: error instanceof Error ? error.message : "Synchronisation PC impossible"
        }));
      });
    }
    window.addEventListener("monarque-data-change", handleDataChange);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener("monarque-data-change", handleDataChange);
    };
  }, [appSettings.pcSync, syncHandle]);

  useEffect(() => {
    if (!notificationOpen) return;
    function handleOutsideClick(event: PointerEvent) {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
        setNotificationOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setNotificationOpen(false);
    }
    document.addEventListener("pointerdown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [notificationOpen]);

  function createNotification() {
    const item: AppNotification = {
      id: crypto.randomUUID(),
      title: "Monarque Studio fonctionne !",
      message: "Ton centre de notifications est correctement configuré.",
      date: Date.now(),
      read: false
    };
    setNotifications((current) => [item, ...current]);
    setNotificationOpen(true);
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(item.title, { body: item.message });
    }
  }

  function enableBrowserNotifications() {
    if (!("Notification" in window)) {
      alert("Les notifications du navigateur ne sont pas prises en charge ici.");
      return;
    }
    Notification.requestPermission().then((permission) => {
      if (permission === "granted") {
        new Notification("Monarque Studio", { body: "Les notifications du navigateur sont activées." });
      } else {
        alert("Autorisation refusée. Tu peux la modifier dans les paramètres du navigateur.");
      }
    });
  }

  function addProject(project: Project) {
    setProjects((current) => [project, ...current]);
  }

  function updateProject(project: Project) {
    setProjects((current) => current.map((item) => item.id === project.id ? project : item));
  }

  function deleteProject(id: string) {
    setProjects((current) => current.filter((item) => item.id !== id));
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
        <div className="brand">
          <div className="brand-mark">M</div>
          {!sidebarCollapsed && <div className="brand-text"><strong>MONARQUE</strong><span>STUDIO</span></div>}
          <button className="collapse-button" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label="Réduire la navigation">
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>
        {!sidebarCollapsed && <span className="nav-caption">ESPACE DE TRAVAIL</span>}
        <nav className="side-navigation">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={`nav-item ${activePage === item.id ? "active" : ""}`} onClick={() => setActivePage(item.id)} title={sidebarCollapsed ? item.label : undefined}>
                <Icon size={19} /><span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        {!sidebarCollapsed && (
          <div className="sidebar-bottom">
            <div className="offline-indicator"><span className="online-dot" /><span>Stockage local actif</span></div>
            <span className="version-label">MONARQUE STUDIO · build 011</span>
          </div>
        )}
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Monarque Studio</span><span className="breadcrumb-separator">/</span><span>{pageTitles[activePage]}</span></div>
          <div className="topbar-actions">
            <button className="icon-button search-button" aria-label="Rechercher"><Search size={19} /></button>
            <div className="notification-anchor" ref={notificationRef}>
              <button className={`icon-button notification-toggle ${notificationOpen ? "selected" : ""}`} onClick={() => setNotificationOpen(!notificationOpen)} aria-label="Notifications">
                <Bell size={19} />
                {unreadCount > 0 && <span className="notification-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>}
              </button>
              {notificationOpen && (
                <NotificationPanel
                  notifications={notifications}
                  onRead={(id) => setNotifications((current) => current.map((item) => item.id === id ? { ...item, read: true } : item))}
                  onReadAll={() => setNotifications((current) => current.map((item) => ({ ...item, read: true })))}
                  onDelete={(id) => setNotifications((current) => current.filter((item) => item.id !== id))}
                  onClose={() => setNotificationOpen(false)}
                  onPermission={enableBrowserNotifications}
                />
              )}
            </div>
            <div className="profile-avatar">N</div>
          </div>
        </header>

        <div className="mobile-heading"><span className="eyebrow">MONARQUE STUDIO</span><h1>{pageTitles[activePage]}</h1></div>
        {activePage === "dashboard" && <Dashboard projects={projects} onCreateNotification={createNotification} onNavigate={setActivePage} />}
        {activePage === "development" && <DevelopmentPage projects={projects} onAddProject={addProject} onUpdateProject={updateProject} onDeleteProject={deleteProject} />}
        {activePage === "agenda" && <AgendaPage />}
        {activePage === "information" && <InformationPage />}
        {activePage === "notes" && <NotesPage />}
        {activePage === "settings" && <SettingsPage />}

        <footer className="app-footer">MONARQUE STUDIO <span>•</span> build 011 <span>•</span> LOCAL WORKSPACE</footer>
      </main>

      <nav className="mobile-navigation">
        {navigation.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.id} className={activePage === item.id ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => setActivePage(item.id)} aria-label={item.label}>
              <Icon size={20} />
              <span>{item.label === "Développement" ? "Dev" : item.label === "Informations" ? "Infos" : item.label === "Paramètres" ? "Réglages" : item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
