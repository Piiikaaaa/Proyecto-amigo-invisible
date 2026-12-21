package amigo;

/** Fallo al hablar con el almacenamiento (red, base de datos, disco). Se responde con 503. */
final class StorageException extends RuntimeException {
    StorageException(String message) { super(message); }

    StorageException(String message, Throwable cause) { super(message, cause); }
}
