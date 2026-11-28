from rest_framework import generics, status, viewsets, filters
from rest_framework.decorators import action
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated, BasePermission
from rest_framework.authtoken.models import Token
from rest_framework.authtoken.views import ObtainAuthToken
from .models import User
from .serializers import (
    UserSerializer,
    RegisterSerializer,
    LoginSerializer,
    ChangePasswordSerializer,
)


class IsAdminOrOwner(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and (user.is_staff or user.is_superuser or user.status == User.Status.OWNER)
        )


class RegisterView(generics.CreateAPIView):
    """
    Register a new user and return user info along with DRF auth token.
    """
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        token, _ = Token.objects.get_or_create(user=user)
        user_data = UserSerializer(user, context=self.get_serializer_context()).data
        return Response(
            {
                "token": token.key,
                "user": user_data,
                "message": "User registered successfully.",
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    """
    Authenticate user with username/email and password, returning auth token and user details.
    """
    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = LoginSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']
        token, _ = Token.objects.get_or_create(user=user)
        user_data = UserSerializer(user).data
        return Response(
            {
                "token": token.key,
                "user": user_data,
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    """
    Invalidate current authenticated user's auth token.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        try:
            request.user.auth_token.delete()
        except (AttributeError, Token.DoesNotExist):
            pass
        return Response(
            {"detail": "Successfully logged out."},
            status=status.HTTP_200_OK,
        )


class CurrentUserView(generics.RetrieveUpdateAPIView):
    """
    Retrieve or update currently authenticated user's profile.
    Requires 'Authorization: Token <token>' header.
    """
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user

    def get_queryset(self):
        return User.objects.prefetch_related('stores')


class ChangePasswordView(APIView):
    """
    POST /api/auth/change-password/
    Authenticated user must supply current_password. Rotates the auth token.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        current = serializer.validated_data.get('current_password') or ''
        if not user.check_password(current):
            return Response(
                {'current_password': ['Current password is incorrect.']},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(serializer.validated_data['new_password'])
        user.save(update_fields=['password'])
        Token.objects.filter(user=user).delete()
        token = Token.objects.create(user=user)
        return Response({
            'token': token.key,
            'user': UserSerializer(user).data,
            'message': 'Password updated. Please use the new token.',
        })


class CustomObtainAuthToken(ObtainAuthToken):
    """
    Standard DRF token endpoint returning token and serialized user info.
    """
    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']
        token, _ = Token.objects.get_or_create(user=user)
        return Response({
            'token': token.key,
            'user': UserSerializer(user).data
        })


class UserViewSet(viewsets.ModelViewSet):
    """
    CRUD endpoint for staff/user management.
    List/retrieve: any authenticated user.
    Create/update/delete: admin only.
    GET  /api/users/          – list all users (supports ?search=, ?is_staff=, ?is_active=,?status=)
    GET  /api/users/:id/      – retrieve single user
    POST /api/users/          – create user (admin)
    PATCH/PUT /api/users/:id/ – update user (admin)
    DELETE /api/users/:id/    – delete user (admin)
    """
    serializer_class = UserSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['username', 'email', 'first_name', 'last_name']
    ordering_fields = ['date_joined', 'last_login', 'username']
    ordering = ['-date_joined']

    def get_queryset(self):
        qs = User.objects.prefetch_related('stores').all()
        is_staff = self.request.query_params.get('is_staff')
        if is_staff is not None:
            qs = qs.filter(is_staff=is_staff.lower() in ('true', '1', 'yes'))
        is_active = self.request.query_params.get('is_active')
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() in ('true', '1', 'yes'))
        is_superuser = self.request.query_params.get('is_superuser')
        if is_superuser is not None:
            qs = qs.filter(is_superuser=is_superuser.lower() in ('true', '1', 'yes'))
        role_status = self.request.query_params.get("status")
        if role_status:
            qs = qs.filter(status=role_status.lower())
        store_id = self.request.query_params.get('store')
        if store_id:
            qs = qs.filter(stores__id=store_id)
        return qs.distinct()

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsAuthenticated()]
        return [IsAdminOrOwner()]

    def create(self, request, *args, **kwargs):
        """Create user via RegisterSerializer to handle password hashing and store assignment."""
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        requested_status = str(request.data.get('status') or user.status).lower()
        if requested_status == User.Status.OWNER:
            user.status = User.Status.OWNER
            user.is_staff = True
            user.save(update_fields=['status', 'is_staff'])
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path='set-password')
    def set_password(self, request, pk=None):
        """
        Admin (or the user themselves) sets a new password.
        Self-service requires current_password. Admin override does not.
        Existing tokens are revoked; a new token is returned only when the
        caller is changing their own password.
        """
        user = self.get_object()
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        is_self = request.user.pk == user.pk
        is_admin = (
            request.user.is_staff
            or request.user.is_superuser
            or request.user.status == User.Status.OWNER
        )
        if not is_self and not is_admin:
            return Response(
                {'detail': 'You do not have permission to change this password.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        if is_self and not is_admin:
            current = serializer.validated_data.get('current_password') or ''
            if not user.check_password(current):
                return Response(
                    {'current_password': ['Current password is incorrect.']},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        elif is_self and is_admin:
            current = serializer.validated_data.get('current_password') or ''
            if current and not user.check_password(current):
                return Response(
                    {'current_password': ['Current password is incorrect.']},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        user.set_password(serializer.validated_data['new_password'])
        user.save(update_fields=['password'])
        Token.objects.filter(user=user).delete()
        payload = {
            'message': 'Password updated. Existing sessions were signed out.',
            'user': UserSerializer(user).data,
        }
        if is_self:
            token = Token.objects.create(user=user)
            payload['token'] = token.key
        return Response(payload)

