from app import create_app

app = create_app()

if __name__ == "__main__":
    # Bind to localhost for personal-use single-user app.
    # Port 5001 because macOS AirPlay Receiver squats on 5000.
    app.run(host="127.0.0.1", port=5001, debug=True)
