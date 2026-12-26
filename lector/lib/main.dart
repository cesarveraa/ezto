import 'package:material_ui/material_ui.dart';

import 'screens/homescreen.dart';
import 'screens/login_screen.dart';
import 'services/api.dart';

const fondo = Color(0xFF1E1E1E);

/// Para volver al ingreso desde cualquier pantalla cuando la sesión termina.
final navegador = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.yo.cargar();
  Api.yo.alCerrar = () => navegador.currentState?.pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const LoginScreen()),
        (_) => false,
      );
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    final colores = ColorScheme.fromSeed(seedColor: Colors.tealAccent, brightness: Brightness.dark).copyWith(
      primary: Colors.tealAccent,
      onPrimary: Colors.black,
      surface: fondo,
    );
    return MaterialApp(
      title: 'EzTo Lector',
      debugShowCheckedModeBanner: false,
      navigatorKey: navegador,
      theme: ThemeData(
        colorScheme: colores,
        scaffoldBackgroundColor: fondo,
        appBarTheme: const AppBarTheme(backgroundColor: Colors.black, foregroundColor: Colors.white),
        dialogTheme: const DialogThemeData(backgroundColor: Colors.black),
        elevatedButtonTheme: ElevatedButtonThemeData(
          style: ElevatedButton.styleFrom(
            backgroundColor: Colors.tealAccent,
            foregroundColor: Colors.black,
            minimumSize: const Size(48, 48),
          ),
        ),
      ),
      home: Api.yo.dentro ? const HomeScreen() : const LoginScreen(),
    );
  }
}
