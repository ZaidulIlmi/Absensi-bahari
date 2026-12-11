"""Router API. Semua router didaftarkan di sini agar tes hak akses bisa memeriksa setiap rute
(tests/test_permissions.py: setiap rute wajib punya x-api-id dan require_api)."""

from fastapi import APIRouter

from app.api import (
    audit_logs,
    auth,
    classes,
    dashboard,
    early_arrivals,
    faces,
    health,
    reports,
    sessions,
    settings,
    students,
    teacher,
    teachers,
)

API_ROUTERS: tuple[APIRouter, ...] = (
    health.router,
    auth.router,
    audit_logs.router,
    teachers.router,
    classes.router,
    students.router,
    settings.router,
    faces.teacher_router,
    faces.admin_router,
    teacher.router,
    sessions.router,
    reports.router,
    dashboard.router,
    early_arrivals.router,
)
