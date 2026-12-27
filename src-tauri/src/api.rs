use crate::auth::{self, Tokens};
use crate::{AttendanceSummary, CourseAverage, GradeRow, SchoolYearData, YearInfo};
use reqwest::StatusCode;
use serde_json::Value;
use std::time::Duration;

const MAX_NETWORK_RETRIES: u32 = 3;

pub struct MagisterClient {
    http: reqwest::Client,
    tokens: Tokens,
    base: String,
}

fn s(v: &Value) -> Option<String> {
    match v {
        Value::String(x) if !x.trim().is_empty() => Some(x.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}
fn first_string(values: &[Option<String>]) -> String {
    values.iter().find_map(|v| v.clone()).unwrap_or_default()
}
fn items(v: &Value) -> Vec<Value> {
    v["Items"].as_array().or(v["items"].as_array()).cloned().unwrap_or_default()
}
fn text<'a>(v: &'a Value, keys: &[&str]) -> Option<&'a Value> {
    keys.iter().find_map(|k| {
        let x = &v[*k];
        if x.is_null() { None } else { Some(x) }
    })
}

fn label_value(value: &Value) -> Option<String> {
    if let Some(value) = s(value) {
        return Some(value.trim().to_string()).filter(|value| !value.is_empty());
    }
    let label = first_string(&[
        s(&value["Naam"]), s(&value["naam"]),
        s(&value["Omschrijving"]), s(&value["omschrijving"]),
        s(&value["Code"]), s(&value["code"]),
    ]);
    (!label.trim().is_empty()).then_some(label.trim().to_string())
}

/// Prefer the display name returned by the Magister account payload. Some
/// tenants expose only their school-specific Magister hostname, which is a
/// reliable last-resort label for the selected school environment.
fn school_name_from_account(account: &Value, base: &str) -> Option<String> {
    let direct = [
        label_value(&account["Instelling"]),
        label_value(&account["instelling"]),
        label_value(&account["School"]),
        label_value(&account["school"]),
        label_value(&account["Vestiging"]),
        label_value(&account["vestiging"]),
        label_value(&account["Organisatie"]),
        label_value(&account["organisatie"]),
        label_value(&account["Persoon"]["Instelling"]),
        label_value(&account["Persoon"]["instelling"]),
        label_value(&account["Persoon"]["School"]),
        label_value(&account["Persoon"]["school"]),
        label_value(&account["Persoon"]["Vestiging"]),
        label_value(&account["Persoon"]["vestiging"]),
        s(&account["SchoolNaam"]),
        s(&account["schoolNaam"]),
        s(&account["InstellingNaam"]),
        s(&account["instellingNaam"]),
    ].into_iter().flatten().find(|value| !value.trim().is_empty());

    if direct.is_some() {
        return direct;
    }

    let host = url::Url::parse(base).ok()?.host_str()?.to_ascii_lowercase();
    let tenant = host.strip_suffix(".magister.net")?;
    let slug = tenant.split('.').find(|part| !matches!(*part, "api" | "accounts" | "mijn" | "www"))?;
    if slug.is_empty() || slug == "magister" {
        return None;
    }

    let readable = slug
        .split(|character| character == '-' || character == '_' || character == '.')
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ");
    (!readable.is_empty()).then_some(readable)
}

fn profile_value_name(value: &Value) -> Option<String> {
    label_value(value)
}

fn enrollment_school_name(year: &Value) -> Option<String> {
    let direct = [
        label_value(&year["Instelling"]),
        label_value(&year["instelling"]),
        label_value(&year["School"]),
        label_value(&year["school"]),
        label_value(&year["Vestiging"]),
        label_value(&year["vestiging"]),
        label_value(&year["Organisatie"]),
        label_value(&year["organisatie"]),
    ].into_iter().flatten().find(|value| !value.trim().is_empty());
    if direct.is_some() {
        return direct;
    }

    for parent in ["Opleiding", "opleiding", "Studie", "studie"] {
        let value = &year[parent];
        for key in ["Instelling", "instelling", "School", "school", "Vestiging", "vestiging"] {
            if let Some(label) = label_value(&value[key]) {
                return Some(label);
            }
        }
    }
    None
}

fn enrollment_profile(year: &Value) -> Option<String> {
    let direct = first_string(&[
        s(&year["ProfielOmschrijving"]), s(&year["profielOmschrijving"]),
        s(&year["ProfielNaam"]), s(&year["profielNaam"]),
        s(&year["ProfielCode"]), s(&year["profielCode"]),
        s(&year["Profielnaam"]), s(&year["profielnaam"]),
    ]);
    if !direct.trim().is_empty() {
        return Some(direct.trim().to_string());
    }

    for key in ["Profiel", "profiel", "Profielen", "profielen"] {
        let value = &year[key];
        if let Some(values) = value.as_array() {
            let labels = values.iter().filter_map(profile_value_name).collect::<Vec<_>>();
            if !labels.is_empty() {
                return Some(labels.join(" / "));
            }
        } else if let Some(label) = profile_value_name(value) {
            return Some(label);
        }
    }

    for parent in ["Opleiding", "opleiding", "Studie", "studie"] {
        let value = &year[parent];
        for key in ["Profiel", "profiel", "Profielen", "profielen"] {
            let nested = &value[key];
            if let Some(values) = nested.as_array() {
                let labels = values.iter().filter_map(profile_value_name).collect::<Vec<_>>();
                if !labels.is_empty() {
                    return Some(labels.join(" / "));
                }
            } else if let Some(label) = profile_value_name(nested) {
                return Some(label);
            }
        }
    }

    None
}

fn is_average(g: &Value) -> bool {
    // Magister's documented/internal enum: 1 = individual grade, 2 = average.
    // Gemairo maps GradeType._type === 2 to "average".
    let kind = first_string(&[
        s(&g["kolom"]["type"]), s(&g["type"]), s(&g["CijferKolom"]["KolomOmschrijving"]),
    ]).to_lowercase();
    g["CijferKolom"]["KolomSoort"].as_i64() == Some(2)
        || kind.contains("gemiddelde")
        || kind == "average"
}
fn course_name(g: &Value) -> String {
    let vak = &g["Vak"];
    first_string(&[
        s(&vak["Omschrijving"]), s(&vak["omschrijving"]), s(&vak["Naam"]),
        s(&g["vak"]["Omschrijving"]), s(&g["vak"]["omschrijving"]), s(&g["vak"]["Naam"]),
    ])
}

fn subject_name(subject: &Value) -> String {
    first_string(&[
        s(&subject["Omschrijving"]), s(&subject["omschrijving"]),
        s(&subject["Naam"]), s(&subject["naam"]),
        s(&subject["VakOmschrijving"]), s(&subject["vakOmschrijving"]),
        s(&subject["VakNaam"]), s(&subject["vakNaam"]),
    ])
}

fn add_course(courses: &mut Vec<String>, name: String) {
    let name = name.trim().to_string();
    if name.is_empty() { return; }
    if !courses.iter().any(|existing| existing.eq_ignore_ascii_case(&name)) {
        courses.push(name);
    }
}

/// Magister includes the student's enrolled subjects on enrollments and
/// appointment records as a Vakken array. Keep this separate from grades:
/// a course with no posted grades must still be available in the study timer.
fn collect_courses(value: &Value, courses: &mut Vec<String>) {
    for key in ["Vakken", "vakken"] {
        if let Some(subjects) = value[key].as_array() {
            for subject in subjects {
                add_course(courses, subject_name(subject));
            }
        }
    }

    for key in ["Vak", "vak"] {
        let subject = &value[key];
        if subject.is_object() {
            add_course(courses, subject_name(subject));
        } else if let Some(name) = s(subject) {
            add_course(courses, name);
        }
    }
}
fn grade_string(g: &Value) -> String {
    first_string(&[s(&g["CijferStr"]), s(&g["waarde"])])
}
fn date_only(value: &str) -> String {
    value.get(0..10).unwrap_or(value).to_string()
}

impl MagisterClient {
    pub async fn new(tokens: Tokens) -> Result<Self, String> {
        let mut c = Self { http: reqwest::Client::new(), tokens, base: String::new() };
        let meta = c.get_json("https://magister.net/.well-known/host-meta.json?rel=magister-api").await?;
        let href = meta["links"][0]["href"].as_str().ok_or("Could not find school API host")?;
        let u = url::Url::parse(href).map_err(|e| e.to_string())?;
        c.base = format!("{}://{}", u.scheme(), u.host_str().unwrap_or_default());
        Ok(c)
    }

    async fn get_json(&mut self, url: &str) -> Result<Value, String> {
        let mut net_tries = 0;
        let mut refreshed = false;
        loop {
            let res = match self.http.get(url).bearer_auth(&self.tokens.access_token).send().await {
                Ok(r) => r,
                Err(e) => {
                    net_tries += 1;
                    if net_tries > MAX_NETWORK_RETRIES { return Err(format!("Network error: {e}")); }
                    tokio::time::sleep(Duration::from_secs(net_tries as u64)).await;
                    continue;
                }
            };
            match res.status() {
                StatusCode::TOO_MANY_REQUESTS => {
                    let body: Value = res.json().await.unwrap_or(Value::Null);
                    tokio::time::sleep(Duration::from_secs(body["secondsLeft"].as_u64().unwrap_or(1) + 1)).await;
                }
                StatusCode::UNAUTHORIZED if !refreshed => {
                    let rt = self.tokens.refresh_token.clone().ok_or("Session expired")?;
                    let new = auth::refresh(&rt).await?;
                    self.tokens = Tokens { refresh_token: new.refresh_token.clone().or(Some(rt)), ..new };
                    refreshed = true;
                }
                st if st.is_success() => return res.json().await.map_err(|e| e.to_string()),
                st => {
                    let body = res.text().await.unwrap_or_default();
                    return Err(format!("Magister returned {st} for {url}: {body}"));
                }
            }
        }
    }

    pub fn refresh_token(&self) -> Option<String> { self.tokens.refresh_token.clone() }

    pub async fn school_name(&mut self) -> Result<Option<String>, String> {
        let base = self.base.clone();
        let account = self.get_json(&format!("{base}/api/account")).await?;
        Ok(school_name_from_account(&account, &base))
    }

    fn year_label(year: &Value) -> (String, String) {
        let begin = first_string(&[s(&year["begin"]), s(&year["Begin"])]);
        let end = first_string(&[s(&year["einde"]), s(&year["Einde"])]);
        let class_label = first_string(&[
            s(&year["Groep"]["Omschrijving"]), s(&year["Groep"]["omschrijving"]),
            s(&year["groep"]["Omschrijving"]), s(&year["groep"]["omschrijving"]),
            s(&year["Groep"]["Code"]), s(&year["groep"]["code"]),
            s(&year["Lesgroep"]["Omschrijving"]), s(&year["lesgroep"]["Omschrijving"]),
            s(&year["Type"]["Omschrijving"]), s(&year["type"]["Omschrijving"]),
            s(&year["Opleiding"]["Omschrijving"]), s(&year["opleiding"]["Omschrijving"]),
        ]);
        let period = format!("{}–{}", begin.get(0..4).unwrap_or(""), end.get(0..4).unwrap_or(""));
        (class_label, period)
    }

    /// Lists the student's school years (classes) without fetching grades.
    pub async fn list_years(&mut self) -> Result<Vec<YearInfo>, String> {
        let b = self.base.clone();
        let account = self.get_json(&format!("{b}/api/account")).await?;
        let pid = account["Persoon"]["Id"].as_i64().ok_or("No student ID in account")?;
        let years_json = self.get_json(&format!("{b}/api/leerlingen/{pid}/aanmeldingen?begin=1970-01-01")).await?;
        Ok(items(&years_json).iter().filter_map(|y| {
            let id = y["id"].as_i64().or(y["Id"].as_i64())?;
            let (class_label, period) = Self::year_label(y);
            let begin = first_string(&[s(&y["begin"]), s(&y["Begin"])]);
            Some(YearInfo { id, class_label, period, begin })
        }).collect())
    }

    pub async fn fetch_all(&mut self, only: Option<Vec<i64>>) -> Result<Vec<SchoolYearData>, String> {
        let b = self.base.clone();
        let account = self.get_json(&format!("{b}/api/account")).await?;
        let pid = account["Persoon"]["Id"].as_i64().ok_or("No student ID in account")?;
        let years_json = self.get_json(&format!("{b}/api/leerlingen/{pid}/aanmeldingen?begin=1970-01-01")).await?;
        let years = items(&years_json);
        if years.is_empty() { return Err("No school years found".into()); }
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();

        let mut result = Vec::new();
        for year in years {
            let yid = year["id"].as_i64().or(year["Id"].as_i64()).ok_or("School year without id")?;
            let begin = first_string(&[s(&year["begin"]), s(&year["Begin"])]);
            let end = first_string(&[s(&year["einde"]), s(&year["Einde"])]);
            if begin.is_empty() || end.is_empty() { continue; }

            // Always fetch the school year active today, even when the user
            // selected historical years only. This keeps current subjects
            // available to the timer and Studiesets independently of grade
            // history selection.
            let starts = date_only(&begin);
            let ends = date_only(&end);
            let is_current_school_year = starts <= today && today <= ends;
            if let Some(ids) = &only {
                if !ids.contains(&yid) && !is_current_school_year { continue; }
            }
            let period_label = format!("{}–{}", begin.get(0..4).unwrap_or(""), end.get(0..4).unwrap_or(""));
            // Use Magister enrollment metadata to show the actual class/group.
            let class_label = first_string(&[
                s(&year["Groep"]["Omschrijving"]), s(&year["Groep"]["omschrijving"]),
                s(&year["groep"]["Omschrijving"]), s(&year["groep"]["omschrijving"]),
                s(&year["Lesgroep"]["Omschrijving"]), s(&year["lesgroep"]["Omschrijving"]),
                s(&year["Type"]["Omschrijving"]), s(&year["type"]["Omschrijving"]),
                s(&year["Opleiding"]["Omschrijving"]),
            ]);
            let label = if class_label.is_empty() { period_label } else { format!("{class_label} · {period_label}") };
            let grade_url = format!("{b}/api/personen/{pid}/aanmeldingen/{yid}/cijfers/cijferoverzichtvooraanmelding?actievePerioden=false&alleenBerekendeKolommen=false&alleenPTAKolommen=false&peildatum={end}");
            let grades_json = self.get_json(&grade_url).await?;
            let all = items(&grades_json);
            let mut grades = Vec::new();
            let mut averages: Vec<CourseAverage> = Vec::new();
            let mut courses = Vec::new();

            collect_courses(&year, &mut courses);
            for g in &all {
                let course = course_name(g);
                add_course(&mut courses, course.clone());
                let value = grade_string(g);
                if is_average(g) && !course.is_empty() && !value.is_empty() {
                    if let Some(existing) = averages.iter_mut().find(|a| a.course == course) {
                        existing.average = value.clone();
                    } else {
                        averages.push(CourseAverage { course: course.clone(), average: value.clone() });
                    }
                }
                if g["CijferKolom"]["KolomSoort"].as_i64() != Some(1) { continue; }
                let col = g["CijferKolom"]["Id"].as_i64().unwrap_or_default();
                let extra = self.get_json(&format!("{b}/api/personen/{pid}/aanmeldingen/{yid}/cijfers/extracijferkolominfo/{col}")).await
                    .unwrap_or(Value::Null);
                let title = first_string(&[
                    s(&g["omschrijving"]), s(&g["kolom"]["omschrijving"]),
                    s(&extra["WerkInformatieOmschrijving"]), s(&extra["KolomOmschrijving"]),
                    s(&g["CijferKolom"]["KolomOmschrijving"]),
                ]);
                let weight = first_string(&[
                    s(&g["kolom"]["weegfactor"]), s(&extra["Weging"]), s(&g["weegfactor"]),
                ]);
                let subtitle = first_string(&[
                    s(&extra["WerkInformatieOmschrijving"]), s(&g["CijferKolom"]["KolomNaam"]), s(&g["CijferKolom"]["KolomKop"]),
                ]);
                let date = first_string(&[s(&g["DatumIngevoerd"]), s(&g["ingevoerdOp"]), s(&g["datumIngevoerd"])]);
                let period = first_string(&[s(&g["CijferPeriode"]["Naam"]), s(&g["CijferPeriode"]["Omschrijving"])]);
                let pta = g["CijferKolom"]["IsPTAKolom"].as_bool()
                    .or(extra["IsPTAKolom"].as_bool()).or(extra["IsPTA"].as_bool()).unwrap_or(false);
                let passed = g["IsVoldoende"].as_bool();
                grades.push(GradeRow { course, title, grade: value, weight, subtitle, date, period, pta, passed, column_id: col });
            }

            for course in self.fetch_courses(pid, &begin, &end).await {
                add_course(&mut courses, course);
            }
            courses.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));

            let attendance = self.fetch_attendance(pid, &begin, &end).await.unwrap_or_default();
            result.push(SchoolYearData {
                id: yid,
                label,
                begin,
                end,
                grades,
                course_averages: averages,
                courses,
                profile: enrollment_profile(&year),
                school_name: enrollment_school_name(&year),
                attendance,
            });
        }
        if result.is_empty() { return Err("No usable school years were returned by Magister".into()); }
        Ok(result)
    }

    async fn fetch_courses(&mut self, pid: i64, begin: &str, end: &str) -> Vec<String> {
        let b = self.base.clone();
        let from = date_only(begin);
        let until = date_only(end);
        let url = format!("{b}/api/leerlingen/{pid}/afspraken?status=actief&begin={from}&einde={until}");
        let mut courses = Vec::new();

        match self.get_json(&url).await {
            Ok(appointments) => {
                for appointment in items(&appointments) {
                    collect_courses(&appointment, &mut courses);
                }
            }
            Err(error) => {
                // Grade overview / enrollment data remain usable when the
                // school disables timetable access for this Magister account.
                eprintln!("Magister vakken uit lesafspraken konden niet worden geladen: {error}");
            }
        }

        courses
    }

    async fn fetch_attendance(&mut self, pid: i64, begin: &str, end: &str) -> Result<AttendanceSummary, String> {
        let b = self.base.clone();
        let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
        let end_date = date_only(end);
        let until = if today < end_date { today } else { end_date };
        let from = date_only(begin);
        let ver_url = format!("{b}/api/m6/leerlingen/{pid}/verantwoordingen?begin={from}&einde={until}");
        let lessons_url = format!("{b}/api/leerlingen/{pid}/afspraken?status=actief&begin={from}&einde={until}");
        let ver_json = self.get_json(&ver_url).await;
        let lesson_json = self.get_json(&lessons_url).await;
        let ver = ver_json.map(|v| items(&v)).unwrap_or_default();
        let lessons = lesson_json.map(|v| items(&v)).unwrap_or_default();
        if ver.is_empty() { return Ok(AttendanceSummary::default()); }
        let total = if lessons.is_empty() { ver.len() } else { lessons.len() };
        let mut absent = 0usize;
        let mut sick = 0usize;
        let mut unauthorized = 0usize;
        let mut late = 0usize;
        let mut excused = 0usize;

        for entry in &ver {
            let regs = entry["verantwoordingen"].as_array()
                .or(entry["registraties"].as_array())
                .cloned()
                .unwrap_or_else(|| text(entry, &["verantwoording"]).cloned().into_iter().collect());
            let mut category = "";
            let mut is_ok = true;
            for reg in regs {
                let raw = first_string(&[
                    s(&reg["reden"]["verantwoordingType"]), s(&reg["verantwoordingType"]),
                    s(&reg["reden"]["code"]), s(&reg["attendanceTypeCode"]), s(&reg["code"]), s(&reg["type"]),
                ]).to_uppercase();
                let typ = match raw.as_str() {
                    "AB" | "ABSENT" | "ABSENTIE" => "AB",
                    "ZK" | "ZIEK" => "ZK",
                    "UI" | "UITGESTUURD" => "UI",
                    "TL" | "TELAAT" => "TL",
                    "VR" | "VRIJSTELLING" => "VR",
                    _ => "",
                };
                if ["AB", "ZK", "UI"].contains(&typ) {
                    category = typ;
                    is_ok = reg["reden"]["isGeoorloofd"].as_bool()
                        .or(reg["isGeoorloofd"].as_bool())
                        .or(reg["geoorloofd"].as_bool()).unwrap_or(true);
                    break;
                }
                if typ == "VR" { category = "VR"; }
                if typ == "TL" && category.is_empty() { category = "TL"; }
            }
            match category {
                "AB" | "UI" => { absent += 1; if !is_ok { unauthorized += 1; } }
                "ZK" => { absent += 1; sick += 1; }
                "VR" => excused += 1,
                "TL" => late += 1,
                _ => {}
            }
        }
        let counted = total.saturating_sub(excused);
        let present = counted.saturating_sub(absent);
        let percentage = if counted > 0 { (present as f64 * 100.0 / counted as f64).round() as u8 } else { 0 };
        Ok(AttendanceSummary { total_lessons: total, absent, sick, unauthorized, late, excused, present, percentage })
    }
}
