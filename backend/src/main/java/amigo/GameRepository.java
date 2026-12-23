package amigo;

/** Almacenamiento de sorteos. Implementaciones: {@link FileGameRepository} (desarrollo) y {@link SupabaseGameRepository}. */
interface GameRepository {

    /** Guarda un sorteo nuevo con todos sus participantes. */
    void insert(Game g);

    /** Devuelve el sorteo o null si no existe. */
    Game find(String id);

    /**
     * Marca de forma ATÓMICA a un participante como «ya abierto» si todavía no lo estaba.
     * @return true si esta llamada lo marcó; false si otra petición se le adelantó.
     */
    boolean claimDraw(String gameId, String participantId, String token, long drawnAt);

    /** Quita la marca de «abierto» (el reparto no cambia). */
    void clearDraw(String gameId, String participantId);

    /** Sorteos de una cuenta, del más reciente al más antiguo. */
    java.util.List<Game> listByOwner(String ownerId);

    /** Todos los sorteos (panel de administración), del más reciente al más antiguo. */
    java.util.List<Game> listAll();

    /** Actualiza los datos del sorteo (título, presupuesto, temas). No toca participantes ni reparto. */
    void updateGame(Game g);

    /** Cambia el nombre y el tema de un participante. El reparto (targetId) nunca se modifica. */
    void updateParticipant(String gameId, String participantId, String name, String theme);

    /** Elimina un sorteo con todos sus participantes. Devuelve false si no existía. */
    boolean delete(String id);

    /** Consulta mínima para comprobar que el almacenamiento responde (y mantener activa la base de datos). */
    void ping();

    /** Borra los sorteos creados antes de la fecha dada (milisegundos epoch). Devuelve cuántos. */
    int purgeOlderThan(long createdBeforeMillis);
}
