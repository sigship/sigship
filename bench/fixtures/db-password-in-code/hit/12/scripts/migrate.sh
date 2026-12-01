#!/bin/sh
psql "postgresql://<<SPLIT>>deploy:F141BF064639@db.qwertyuiopasdf.supabase.co:5432/postgres" -f migrations/latest.sql
