import os
import sys
import socket
import uvicorn

def find_available_port(start_port=8000, max_attempts=10):
    """Finds the first available port starting from start_port."""
    for port in range(start_port, start_port + max_attempts):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(('127.0.0.1', port)) != 0:
                return port
    return start_port

def main():
    # Add backend directory to python path
    base_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.join(base_dir, "backend")
    sys.path.insert(0, backend_dir)

    # Seed data if necessary
    from seed_data import seed_database
    seed_database()

    desired_port = int(os.environ.get("PORT", 8000))
    port = find_available_port(desired_port)
    host = os.environ.get("HOST", "127.0.0.1")

    print("\n" + "="*65)
    print("  🩺 DIAGNOSTWIN AI: PATIENT & HOSPITAL DIGITAL TWIN SYSTEM")
    print("="*65)
    print(f"  ► Main Home Portal:          http://localhost:{port}/")
    print(f"  ► Patient Digital Twin:      http://localhost:{port}/patient")
    print(f"  ► Hospital Operations Twin:  http://localhost:{port}/hospital")
    print("="*65)
    print("  🔒 Hospital Twin Default Credentials:")
    print("     Login ID:  hospital_admin")
    print("     Password:  twin@hospital2026")
    print("="*65 + "\n")

    uvicorn.run("main:app", host=host, port=port, reload=True, app_dir=backend_dir)

if __name__ == "__main__":
    main()
