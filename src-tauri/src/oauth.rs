use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;
use url::Url;

const WINDOW_LABEL: &str = "school-login";
const SUPABASE_AUTH_HOST: &str = "xkdzglssefrlzkbnzerd.supabase.co";
const CALLBACK_HOST: &str = "gruttostudy.pages.dev";

fn is_allowed_authorize_url(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some(SUPABASE_AUTH_HOST)
        && url.path() == "/auth/v1/authorize"
}

fn is_grutto_callback(url: &Url, callback: &Url) -> bool {
    if url.scheme() != callback.scheme()
        || url.host_str() != callback.host_str()
        || url.path() != callback.path()
    {
        return false;
    }

    url.query_pairs()
        .any(|(key, _)| key == "code" || key == "error")
        || url.fragment()
            .map(|fragment| {
                url::form_urlencoded::parse(fragment.as_bytes())
                    .any(|(key, _)| key == "code" || key == "error")
            })
            .unwrap_or(false)
}

/// Opens the Supabase-hosted Microsoft OAuth flow in a dedicated Grutto
/// desktop webview. The PKCE verifier stays in the main Grutto webview's
/// Supabase storage; only the final authorization URL is returned to it.
pub async fn open_school_login(
    app: &tauri::AppHandle,
    oauth_url: String,
    callback_url: String,
) -> Result<String, String> {
    let auth_url = Url::parse(&oauth_url)
        .map_err(|_| "Microsoft-login URL van Grutto is ongeldig.".to_string())?;
    if !is_allowed_authorize_url(&auth_url) {
        return Err("Grutto heeft een onverwachte OAuth-provider-URL geweigerd.".into());
    }

    let callback = Url::parse(&callback_url)
        .map_err(|_| "Terugkeeradres van Grutto is ongeldig.".to_string())?;
    if callback.scheme() != "https"
        || callback.host_str() != Some(CALLBACK_HOST)
        || callback.path() != "/auth"
        || !callback.query_pairs().any(|(key, value)| key == "schoolLogin" && value == "1")
    {
        return Err("Het terugkeeradres komt niet overeen met de Grutto-loginpagina.".into());
    }

    if let Some(old) = app.get_webview_window(WINDOW_LABEL) {
        let _ = old.close();
    }

    let (tx, rx) = oneshot::channel::<Result<String, String>>();
    let tx = Arc::new(Mutex::new(Some(tx)));

    let nav_tx = tx.clone();
    let nav_app = app.clone();
    let callback_for_nav = callback.clone();
    let window = WebviewWindowBuilder::new(
        app,
        WINDOW_LABEL,
        WebviewUrl::External(auth_url),
    )
    .title("Inloggen met je schoolaccount")
    .inner_size(480.0, 720.0)
    .resizable(true)
    .on_navigation(move |url| {
        if is_grutto_callback(url, &callback_for_nav) {
            if let Some(sender) = nav_tx.lock().unwrap_or_else(|error| error.into_inner()).take() {
                let _ = sender.send(Ok(url.as_str().to_string()));
            }
            let handle = nav_app.clone();
            std::thread::spawn(move || {
                if let Some(login_window) = handle.get_webview_window(WINDOW_LABEL) {
                    let _ = login_window.close();
                }
            });
            return false;
        }
        true
    })
    .build()
    .map_err(|error| format!("Microsoft-loginvenster openen is mislukt: {error}"))?;

    let close_tx = tx.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            if let Some(sender) = close_tx.lock().unwrap_or_else(|error| error.into_inner()).take() {
                let _ = sender.send(Err("Inloggen geannuleerd.".into()));
            }
        }
    });

    match tokio::time::timeout(Duration::from_secs(300), rx).await {
        Ok(Ok(Ok(return_url))) => Ok(return_url),
        Ok(Ok(Err(message))) => Err(message),
        Ok(Err(_)) => Err("De schoollogin is onverwacht beëindigd.".into()),
        Err(_) => {
            if let Some(login_window) = app.get_webview_window(WINDOW_LABEL) {
                let _ = login_window.close();
            }
            Err("De schoollogin is verlopen. Probeer het opnieuw.".into())
        }
    }
}
