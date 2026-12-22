package amigo;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Almacén en un fichero JSON. Pensado SOLO para desarrollo local y tests:
 * en Render el disco es efímero, así que en producción se usa Supabase.
 */
final class FileGameRepository implements GameRepository {
    private final Map<String, Game> games = new LinkedHashMap<>();
    private final Path file;

    FileGameRepository(Path file) {
        this.file = file;
        load();
    }

    @Override
    public synchronized void insert(Game g) {
        games.put(g.id, g);
        try {
            save();
        } catch (StorageException e) {
            games.remove(g.id);
            throw e;
        }
    }

    @Override
    public synchronized Game find(String id) {
        return id == null ? null : games.get(id);
    }

    @Override
    public synchronized boolean claimDraw(String gameId, String participantId, String token, long drawnAt) {
        Game g = games.get(gameId);
        Game.Participant p = g == null ? null : g.participant(participantId);
        if (p == null || p.drawn()) return false;
        p.token = token;
        p.drawnAt = drawnAt;
        try {
            save();
        } catch (StorageException e) {
            // El reparto ya está guardado desde la creación; solo se perdería la marca de «abierto».
            System.err.println("Aviso: no se pudo guardar el estado del sorteo: " + e.getMessage());
        }
        return true;
    }

    @Override
    public synchronized void clearDraw(String gameId, String participantId) {
        Game g = games.get(gameId);
        Game.Participant p = g == null ? null : g.participant(participantId);
        if (p == null) return;
        p.token = null;
        p.drawnAt = 0;
        save();
    }

    @Override
    public synchronized List<Game> listByOwner(String ownerId) {
        List<Game> out = new ArrayList<>();
        for (Game g : games.values()) if (ownerId != null && ownerId.equals(g.ownerId)) out.add(g);
        out.sort((a, b) -> Long.compare(b.createdAt, a.createdAt));
        return out;
    }

    @Override
    public synchronized List<Game> listAll() {
        List<Game> out = new ArrayList<>(games.values());
        out.sort((a, b) -> Long.compare(b.createdAt, a.createdAt));
        return out;
    }

    @Override
    public synchronized void updateGame(Game upd) {
        Game g = games.get(upd.id);
        if (g == null) return;
        g.title = upd.title;
        g.budget = upd.budget;
        g.budgetMin = upd.budgetMin;
        g.budgetMax = upd.budgetMax;
        g.themes.clear();
        g.themes.addAll(upd.themes);
        save();
    }

    @Override
    public synchronized void updateParticipant(String gameId, String participantId, String name, String theme) {
        Game g = games.get(gameId);
        Game.Participant p = g == null ? null : g.participant(participantId);
        if (p == null) return;
        p.name = name;
        p.theme = theme;
        save();
    }

    @Override
    public synchronized boolean delete(String id) {
        boolean existed = games.remove(id) != null;
        if (existed) save();
        return existed;
    }

    @Override
    public synchronized int purgeOlderThan(long cutoff) {
        int n = 0;
        for (Iterator<Game> it = games.values().iterator(); it.hasNext(); ) {
            if (it.next().createdAt < cutoff) { it.remove(); n++; }
        }
        if (n > 0) save();
        return n;
    }

    @Override
    public void ping() { /* el fichero siempre está disponible */ }

    synchronized int size() { return games.size(); }

    @SuppressWarnings("unchecked")
    private void load() {
        if (file == null || !Files.exists(file)) return;
        try {
            Map<String, Object> root = (Map<String, Object>) Json.parse(Files.readString(file, StandardCharsets.UTF_8));
            for (Object o : (List<Object>) root.get("games")) {
                Game g = Game.fromMap((Map<String, Object>) o);
                games.put(g.id, g);
            }
            System.out.println("Sorteos cargados del fichero: " + games.size());
        } catch (Exception e) {
            try {
                Path backup = file.resolveSibling(file.getFileName() + ".corrupto-" + System.currentTimeMillis());
                Files.move(file, backup);
                System.err.println("No se pudo leer " + file + " (" + e.getMessage() + "). Copia guardada en " + backup);
            } catch (IOException io) {
                System.err.println("No se pudo leer " + file + " ni hacer copia: " + io.getMessage());
            }
        }
    }

    /** Escribe todo en disco de forma atómica (fichero temporal + renombrado). */
    private void save() {
        if (file == null) return;
        try {
            Path parent = file.toAbsolutePath().getParent();
            if (parent != null) Files.createDirectories(parent);
            List<Object> list = new ArrayList<>();
            for (Game g : games.values()) list.add(g.toMap());
            Map<String, Object> root = new LinkedHashMap<>();
            root.put("games", list);
            Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
            Files.writeString(tmp, Json.write(root), StandardCharsets.UTF_8);
            try {
                Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            throw new StorageException("No se pudo escribir " + file, e);
        }
    }
}
