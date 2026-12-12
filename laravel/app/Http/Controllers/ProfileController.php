<?php
namespace App\Http\Controllers;
use App\Services\AuthApi;
use Illuminate\Http\Request;

final class ProfileController extends Controller
{
    public function edit() { return view('profile.edit',['user'=>session('soa.user')]); }
    public function update(Request $request, AuthApi $auth)
    {
        $values=$request->validate(['name'=>['required','string','max:255'],'theme'=>['required','in:system,light,dark']]);
        $auth->updateProfile($values);
        return to_route('profile.edit')->with('success','Pengaturan akun disimpan.')->withCookie(cookie('soa_appearance',$values['theme'],525600,null,null,null,true,false,'lax'));
    }
    public function password(Request $request,AuthApi $auth)
    {
        $values=$request->validate(['current_password'=>['required','string','max:100'],'new_password'=>['required','string','min:8','max:100','different:current_password'],'new_password_confirmation'=>['required','same:new_password']]);
        $auth->changePassword($values);
        return to_route('login')->with('success','Password berhasil diubah. Silakan masuk kembali. Semua sesi sebelumnya sudah diakhiri.');
    }
}
