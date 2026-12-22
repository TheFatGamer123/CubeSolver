// Window geometry validation and defaults.
//
// Saved bounds are logical pixels (the same units Electron's BrowserWindow
// bounds used), validated against monitor work areas so a window can never be
// restored completely off-screen. Pure logic lives here so it can be unit
// tested without a windowing system.

use serde_json::{json, Value};

pub const MIN_WIDTH: f64 = 900.0;
pub const MIN_HEIGHT: f64 = 640.0;
pub const MAX_SIZE: f64 = 8000.0;
pub const TITLEBAR_HEIGHT: f64 = 48.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WindowState {
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub width: f64,
    pub height: f64,
    pub maximized: bool,
}

fn js_round(value: f64) -> f64 {
    (value + 0.5).floor()
}

fn clamp(value: f64, lo: f64, hi: f64) -> f64 {
    value.max(lo).min(hi)
}

/// Requires the title bar and a useful chunk of the window to be reachable.
pub fn is_on_some_display(x: f64, y: f64, width: f64, height: f64, work_areas: &[Rect]) -> bool {
    work_areas.iter().any(|a| {
        let overlap_x = (x + width).min(a.x + a.width) - x.max(a.x);
        let overlap_y = (y + height).min(a.y + a.height) - y.max(a.y);
        overlap_x >= 320.0 && overlap_y >= 120.0 && y >= a.y - 8.0 && y + TITLEBAR_HEIGHT <= a.y + a.height
    })
}

pub fn default_window_state(area: Rect) -> WindowState {
    WindowState {
        x: None,
        y: None,
        width: js_round(clamp(area.width - 140.0, 1000.0, 1480.0)),
        height: js_round(clamp(area.height - 100.0, 700.0, 980.0)),
        maximized: false,
    }
}

/// Parse a stored window-state JSON value, or None if the file has no usable
/// size. Matches the Electron readWindowState rules.
pub fn parse_window_state(raw: &Value, work_areas: &[Rect]) -> Option<WindowState> {
    let obj = raw.as_object()?;
    let raw_width = obj.get("width").and_then(Value::as_f64)?;
    let raw_height = obj.get("height").and_then(Value::as_f64)?;
    if !raw_width.is_finite() || !raw_height.is_finite() {
        return None;
    }
    let width = js_round(clamp(raw_width, MIN_WIDTH, MAX_SIZE));
    let height = js_round(clamp(raw_height, MIN_HEIGHT, MAX_SIZE));
    let maximized = obj.get("maximized").and_then(Value::as_bool).unwrap_or(false);
    let mut state = WindowState { x: None, y: None, width, height, maximized };
    if let (Some(raw_x), Some(raw_y)) =
        (obj.get("x").and_then(Value::as_f64), obj.get("y").and_then(Value::as_f64))
    {
        if raw_x.is_finite() && raw_y.is_finite() && is_on_some_display(raw_x, raw_y, width, height, work_areas) {
            state.x = Some(js_round(raw_x));
            state.y = Some(js_round(raw_y));
        }
    }
    Some(state)
}

/// Build the persisted JSON object for the window state.
pub fn window_state_to_json(x: f64, y: f64, width: f64, height: f64, maximized: bool) -> Value {
    json!({
        "x": js_round(x),
        "y": js_round(y),
        "width": js_round(width),
        "height": js_round(height),
        "maximized": maximized,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn area() -> Rect {
        Rect { x: 0.0, y: 0.0, width: 1920.0, height: 1040.0 }
    }

    #[test]
    fn defaults_clamp_to_legacy_range() {
        let big = default_window_state(area());
        assert_eq!((big.width, big.height), (1480.0, 940.0));
        assert!(!big.maximized);

        let medium = default_window_state(Rect { x: 0.0, y: 0.0, width: 1366.0, height: 728.0 });
        assert_eq!((medium.width, medium.height), (1226.0, 700.0));

        let small = default_window_state(Rect { x: 0.0, y: 0.0, width: 1024.0, height: 700.0 });
        assert_eq!((small.width, small.height), (1000.0, 700.0));
    }

    #[test]
    fn saved_state_clamps_size_and_validates_position() {
        let areas = [area()];
        let raw = json!({ "x": 100.4, "y": 60.6, "width": 1500.2, "height": 900.7, "maximized": true });
        let state = parse_window_state(&raw, &areas).unwrap();
        assert_eq!(state.x, Some(100.0));
        assert_eq!(state.y, Some(61.0));
        assert_eq!(state.width, 1500.0);
        assert_eq!(state.height, 901.0);
        assert!(state.maximized);

        let tiny = json!({ "width": 200, "height": 100 });
        let state = parse_window_state(&tiny, &areas).unwrap();
        assert_eq!((state.x, state.y), (None, None));
        assert_eq!((state.width, state.height), (MIN_WIDTH, MIN_HEIGHT));
        assert!(!state.maximized);

        let giant = json!({ "width": 99999, "height": 99999 });
        let state = parse_window_state(&giant, &areas).unwrap();
        assert_eq!((state.width, state.height), (MAX_SIZE, MAX_SIZE));

        assert!(parse_window_state(&json!(null), &areas).is_none());
        assert!(parse_window_state(&json!({ "width": 1000 }), &areas).is_none());
        assert!(parse_window_state(&json!({ "width": "1000", "height": 800 }), &areas).is_none());
    }

    #[test]
    fn off_screen_positions_are_rejected() {
        let areas = [Rect { x: 0.0, y: 0.0, width: 1920.0, height: 1040.0 }];
        assert!(is_on_some_display(100.0, 100.0, 1000.0, 700.0, &areas));
        // Mostly off the right edge: overlap < 320.
        assert!(!is_on_some_display(1650.0, 100.0, 1000.0, 700.0, &areas));
        // Title bar above the work area by more than 8px.
        assert!(!is_on_some_display(100.0, -9.0, 1000.0, 700.0, &areas));
        // Title bar able to sit at the top edge with 8px slack.
        assert!(is_on_some_display(100.0, -8.0, 1000.0, 700.0, &areas));
        // Title bar hidden below the bottom of the work area.
        assert!(!is_on_some_display(100.0, 1000.0, 1000.0, 700.0, &areas));
        // A second monitor to the left accepts negative coordinates.
        let multi = [
            Rect { x: 0.0, y: 0.0, width: 1920.0, height: 1040.0 },
            Rect { x: -1920.0, y: 0.0, width: 1920.0, height: 1040.0 },
        ];
        let raw = json!({ "x": -1500, "y": 100, "width": 1000, "height": 700 });
        assert_eq!(parse_window_state(&raw, &multi).unwrap().x, Some(-1500.0));
        assert!(parse_window_state(&raw, &areas).unwrap().x.is_none());
    }

    #[test]
    fn persisted_json_shape_matches_electron() {
        let value = window_state_to_json(10.4, 20.6, 1200.0, 800.2, true);
        assert_eq!(
            value,
            json!({ "x": 10.0, "y": 21.0, "width": 1200.0, "height": 800.0, "maximized": true })
        );
    }
}
