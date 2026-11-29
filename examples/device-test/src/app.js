class App extends $falcon.App {
  onLaunch(options) {
    super.onLaunch(options);
    this.setViewPort(640);
  }
}

export default App;
