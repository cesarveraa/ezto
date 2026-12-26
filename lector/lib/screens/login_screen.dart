import 'package:material_ui/material_ui.dart';

import '../services/api.dart';
import 'homescreen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _servidor = TextEditingController(text: Api.yo.servidor);
  final _correo = TextEditingController();
  final _clave = TextEditingController();
  String? _error;
  bool _entrando = false;

  @override
  void dispose() {
    _servidor.dispose();
    _correo.dispose();
    _clave.dispose();
    super.dispose();
  }

  Future<void> _entrar() async {
    setState(() {
      _entrando = true;
      _error = null;
    });
    try {
      await Api.yo.entrar(_servidor.text, _correo.text, _clave.text);
      if (mounted) {
        await Navigator.pushReplacement(context, MaterialPageRoute<void>(builder: (_) => const HomeScreen()));
      }
    } on ErrorApi catch (e) {
      if (mounted) setState(() => _error = e.mensaje);
    } finally {
      if (mounted) setState(() => _entrando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(32),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Icon(Icons.nfc, size: 80, color: Colors.tealAccent),
                    const SizedBox(height: 16),
                    const Text('EzTo Lector', textAlign: TextAlign.center, style: TextStyle(fontSize: 24, color: Colors.white)),
                    const SizedBox(height: 32),
                    TextField(
                      controller: _servidor,
                      keyboardType: TextInputType.url,
                      autocorrect: false,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'Dirección de EzTo',
                        hintText: '192.168.1.50:8080',
                        helperText: 'La misma que abres en el navegador',
                      ),
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _correo,
                      keyboardType: TextInputType.emailAddress,
                      autocorrect: false,
                      autofillHints: const [AutofillHints.username],
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(labelText: 'Correo'),
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _clave,
                      obscureText: true,
                      autofillHints: const [AutofillHints.password],
                      decoration: const InputDecoration(labelText: 'Contraseña'),
                      onSubmitted: (_) => _entrar(),
                    ),
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 16),
                        child: Text(_error!, style: const TextStyle(color: Colors.redAccent)),
                      ),
                    const SizedBox(height: 32),
                    ElevatedButton(onPressed: _entrando ? null : _entrar, child: Text(_entrando ? 'Entrando…' : 'Entrar')),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
