//! Service de redirection : le chemin le plus sollicité du raccourcisseur de liens, écrit en Rust.
//! Fourni, ne pas modifier : le TP porte sur le Dockerfile. Aucune connaissance de Rust n'est nécessaire.
//!
//!   GET /:code   → 302 vers l'URL d'origine, et compte un clic (404 si inconnu, 503 sans stockage)
//!   GET /sante   → 200 dès que le processus tourne
//!
//! Variables : PORT (3001), REDIS_URL (redis://localhost:6379).
//! `redirecteur --sante` interroge le service local et sort avec le code 0 s'il répond, 1 sinon.

use std::{env, io::Read, io::Write, net::TcpStream, process::ExitCode, time::Duration};

use axum::{
    Router,
    extract::{Path, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use redis::{
    AsyncCommands, RedisResult,
    aio::{ConnectionManager, ConnectionManagerConfig},
};
use tokio::signal::unix::{SignalKind, signal};

#[tokio::main]
async fn main() -> ExitCode {
    let Ok(port) = env::var("PORT").unwrap_or("3001".into()).parse::<u16>() else {
        eprintln!("PORT doit être un entier de 1 à 65535");
        return ExitCode::FAILURE;
    };
    if env::args().nth(1).as_deref() == Some("--sante") {
        return check_health(port);
    }

    let url = env::var("REDIS_URL").unwrap_or("redis://localhost:6379".into());
    let config = ConnectionManagerConfig::new()
        .set_number_of_retries(1)
        .set_connection_timeout(Some(Duration::from_secs(1)))
        .set_response_timeout(Some(Duration::from_secs(1)));
    let store = redis::Client::open(url).and_then(|client| ConnectionManager::new_lazy_with_config(client, config));
    let store = match store {
        Ok(store) => store,
        Err(error) => {
            eprintln!("REDIS_URL invalide : {error}");
            return ExitCode::FAILURE;
        }
    };

    let app = Router::new()
        .route("/sante", get(|| async { "ok" }))
        .route("/{code}", get(follow))
        .with_state(store);

    // 0.0.0.0 : dans un conteneur, écouter sur 127.0.0.1 rendrait le service injoignable de l'extérieur.
    let listener = match tokio::net::TcpListener::bind(("0.0.0.0", port)).await {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("Impossible d'écouter sur le port {port} : {error}");
            return ExitCode::FAILURE;
        }
    };
    println!(r#"{{"niveau":"info","message":"Redirecteur démarré sur le port {port}"}}"#);

    let mut sigterm = signal(SignalKind::terminate()).expect("SIGTERM");
    let shutdown = async move {
        sigterm.recv().await;
    };
    match axum::serve(listener, app).with_graceful_shutdown(shutdown).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    }
}

/// Redirige vers l'URL d'origine et compte le clic, de façon atomique (INCR).
async fn follow(State(mut store): State<ConnectionManager>, Path(code): Path<String>) -> Response {
    let result: RedisResult<Option<String>> = async {
        let url: Option<String> = store.get(format!("lien:{code}")).await?;
        if url.is_some() {
            let _: i64 = store.incr(format!("clics:{code}"), 1).await?;
        }
        Ok(url)
    }
    .await;
    match result {
        Ok(Some(url)) => (StatusCode::FOUND, [(header::LOCATION, url)]).into_response(),
        Ok(None) => (StatusCode::NOT_FOUND, "Introuvable").into_response(),
        Err(error) => {
            eprintln!("Stockage : {error}");
            (StatusCode::SERVICE_UNAVAILABLE, "Stockage momentanément indisponible").into_response()
        }
    }
}

/// Une image minimale n'a ni shell ni curl : le programme sait donc vérifier sa propre santé.
fn check_health(port: u16) -> ExitCode {
    let ask = || -> std::io::Result<bool> {
        let mut stream = TcpStream::connect(("127.0.0.1", port))?;
        stream.set_read_timeout(Some(Duration::from_secs(2)))?;
        stream.write_all(b"GET /sante HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")?;
        let mut response = String::new();
        stream.read_to_string(&mut response)?;
        Ok(response.starts_with("HTTP/1.1 200"))
    };
    if ask().unwrap_or(false) { ExitCode::SUCCESS } else { ExitCode::FAILURE }
}
