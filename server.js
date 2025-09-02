const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const session = require("express-session");
const { v4: uuidv4 } = require("uuid");

const app = express();
const PORT = process.env.PORT || 3000;

// --- Configuración ---
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Elian2025";
const DATA_FILE = path.join(__dirname, "data", "propiedades.json");
const UPLOADS_DIR = path.join(__dirname, "public", "uploads");

// EJS + estáticos
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: true }));

// Sesión simple para panel
app.use(
  session({
    secret: "vaiven-secret-2025",
    resave: false,
    saveUninitialized: false,
  })
);

// Multer: subidas
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOADS_DIR);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    const safeBase = path.basename(file.originalname, ext).replace(/[^\w\-]+/g, "_");
    cb(null, `${Date.now()}_${safeBase}${ext}`);
  },
});
const upload = multer({ storage });

// Helpers
function readData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf-8");
    return JSON.parse(raw);
  } catch (e) {
    return [];
  }
}
function writeData(list) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), "utf-8");
}
function requireAuth(req, res, next) {
  if (req.session && req.session.auth) return next();
  return res.redirect("/admin/login");
}

// --- Rutas públicas ---
app.get("/", (req, res) => {
  const props = readData();
  res.render("index", { props });
});

app.get("/nosotros", (req, res) => {
  res.render("nosotros");
});

app.get("/contacto", (req, res) => {
  res.render("contacto");
});

app.get("/propiedades", (req, res) => {
  const props = readData();
  const op = req.query.op || "Todas";
  const filtered = op === "Todas" ? props : props.filter(p => p.operacion === op);
  res.render("propiedades", { props: filtered, seleccion: op });
});

app.get("/propiedad/:id", (req, res) => {
  const props = readData();
  const p = props.find(x => x.id === req.params.id);
  if (!p) return res.status(404).send("Propiedad no encontrada");
  res.render("detalle", { p });
});

// --- Admin ---
app.get("/admin/login", (req, res) => {
  res.render("admin-login", { error: null });
});
app.post("/admin/login", (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    req.session.auth = true;
    return res.redirect("/admin");
  }
  return res.render("admin-login", { error: "Contraseña incorrecta" });
});
app.get("/admin/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/admin/login"));
});

app.get("/admin", requireAuth, (req, res) => {
  const props = readData();
  res.render("admin", { props });
});

// Crear
app.post("/admin/crear", requireAuth, upload.fields([
  { name: "images", maxCount: 10 },
  { name: "video", maxCount: 1 },
  { name: "sellerPhoto", maxCount: 1 },
]), (req, res) => {
  const list = readData();
  const id = uuidv4();

  const images = (req.files["images"] || []).map(f => `/uploads/${path.basename(f.path)}`);
  const video = (req.files["video"] && req.files["video"][0]) ? `/uploads/${path.basename(req.files["video"][0].path)}` : null;
  const sellerPhoto = (req.files["sellerPhoto"] && req.files["sellerPhoto"][0]) ? `/uploads/${path.basename(req.files["sellerPhoto"][0].path)}` : null;

  const item = {
    id,
    titulo: req.body.titulo || "",
    precio: req.body.precio || "",
    operacion: req.body.operacion || "Venta",
    descripcion: req.body.descripcion || "",
    images,
    video,
    vendedor: {
      nombre: req.body.vendedorNombre || "",
      foto: sellerPhoto,
      whatsapp: req.body.vendedorWhatsapp || "",
      email: req.body.vendedorEmail || "",
    }
  };
  list.push(item);
  writeData(list);
  res.redirect("/admin");
});

// Editar (form)
app.get("/admin/editar/:id", requireAuth, (req, res) => {
  const list = readData();
  const p = list.find(x => x.id === req.params.id);
  if (!p) return res.status(404).send("No existe");
  res.render("admin-editar", { p });
});

// Editar (post)
app.post("/admin/editar/:id", requireAuth, upload.fields([
  { name: "images", maxCount: 10 },
  { name: "video", maxCount: 1 },
  { name: "sellerPhoto", maxCount: 1 },
]), (req, res) => {
  const list = readData();
  const idx = list.findIndex(x => x.id === req.params.id);
  if (idx === -1) return res.status(404).send("No existe");
  const current = list[idx];

  // Si suben nuevas imágenes/video/foto vendedor, reemplazar; si no, conservar
  const newImages = (req.files["images"] || []).map(f => `/uploads/${path.basename(f.path)}`);
  const video = (req.files["video"] && req.files["video"][0]) ? `/uploads/${path.basename(req.files["video"][0].path)}` : current.video;
  const sellerPhoto = (req.files["sellerPhoto"] && req.files["sellerPhoto"][0]) ? `/uploads/${path.basename(req.files["sellerPhoto"][0].path)}` : current.vendedor.foto;

  list[idx] = {
    ...current,
    titulo: req.body.titulo || current.titulo,
    precio: req.body.precio || current.precio,
    operacion: req.body.operacion || current.operacion,
    descripcion: req.body.descripcion || current.descripcion,
    images: newImages.length ? newImages : current.images,
    video,
    vendedor: {
      nombre: req.body.vendedorNombre || current.vendedor.nombre,
      foto: sellerPhoto,
      whatsapp: req.body.vendedorWhatsapp || current.vendedor.whatsapp,
      email: req.body.vendedorEmail || current.vendedor.email,
    }
  };
  writeData(list);
  res.redirect("/admin");
});

// Eliminar
app.post("/admin/eliminar/:id", requireAuth, (req, res) => {
  const list = readData().filter(x => x.id !== req.params.id);
  writeData(list);
  res.redirect("/admin");
});

// --- Start ---
app.listen(PORT, () => {
  console.log(`Inmobiliaria Vaivén escuchando en http://localhost:${PORT}`);
});
